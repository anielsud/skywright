//! roadmesh_rs: the hot core of the road-surface mesher (rm9_points.py `mesh_sheet`), ported from Python/numba.
//!
//! One call meshes one level: denoise the level's points, then greedy insertion of the worst point per triangle into the
//! constrained Delaunay triangulation (incremental: only points in changed triangles are re-located and re-checked), then
//! vertex removal (half-edge collapse) and data-dependent edge flips with the same acceptance rules as the Python, then
//! every held point's residual against the final mesh. The GIL is released for the whole call, so Python threads can
//! mesh several levels at once; the per-point loops inside a level also run on rayon.
use numpy::{IntoPyArray, PyArrayMethods, PyReadonlyArray1, PyReadonlyArray2};
use pyo3::prelude::*;
use pyo3::types::PyDict;
use rayon::prelude::*;
use std::collections::HashSet;

// ------------------------------------------------------------------------------------------------ point grid (CSR)
struct Grid {
    x0: f64,
    z0: f64,
    gr: f64,
    nx: usize,
    ny: usize,
    start: Vec<u32>,
    idx: Vec<u32>,
}

impl Grid {
    fn new(px: &[f64], pz: &[f64], gr: f64) -> Grid {
        let (mut xa, mut xb, mut za, mut zb) = (f64::INFINITY, f64::NEG_INFINITY, f64::INFINITY, f64::NEG_INFINITY);
        for i in 0..px.len() {
            xa = xa.min(px[i]);
            xb = xb.max(px[i]);
            za = za.min(pz[i]);
            zb = zb.max(pz[i]);
        }
        if px.is_empty() {
            xa = 0.0; xb = 0.0; za = 0.0; zb = 0.0;
        }
        let x0 = xa - gr;
        let z0 = za - gr;
        let nx = ((xb - x0) / gr) as usize + 2;
        let ny = ((zb - z0) / gr) as usize + 2;
        let mut cnt = vec![0u32; nx * ny + 1];
        let cell: Vec<usize> = (0..px.len())
            .map(|i| {
                let ci = (((px[i] - x0) / gr) as usize).min(nx - 1);
                let cj = (((pz[i] - z0) / gr) as usize).min(ny - 1);
                cj * nx + ci
            })
            .collect();
        for &c in &cell {
            cnt[c + 1] += 1;
        }
        for k in 0..nx * ny {
            cnt[k + 1] += cnt[k];
        }
        let mut fill = cnt.clone();
        let mut idx = vec![0u32; px.len()];
        for (i, &c) in cell.iter().enumerate() {
            idx[fill[c] as usize] = i as u32;
            fill[c] += 1;
        }
        Grid { x0, z0, gr, nx, ny, start: cnt, idx }
    }
    #[inline]
    fn range(&self, xa: f64, xb: f64, za: f64, zb: f64) -> (usize, usize, usize, usize) {
        let i0 = ((xa - self.x0) / self.gr).floor().max(0.0) as usize;
        let i1 = (((xb - self.x0) / self.gr).floor() + 1.0).max(0.0).min(self.nx as f64) as usize;
        let j0 = ((za - self.z0) / self.gr).floor().max(0.0) as usize;
        let j1 = (((zb - self.z0) / self.gr).floor() + 1.0).max(0.0).min(self.ny as f64) as usize;
        (i0.min(self.nx), i1, j0.min(self.ny), j1)
    }
    #[inline]
    fn cell(&self, g: usize) -> &[u32] {
        &self.idx[self.start[g] as usize..self.start[g + 1] as usize]
    }
}

fn median(v: &mut [f64]) -> f64 {
    let n = v.len();
    if n == 0 {
        return f64::NAN;
    }
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    if n % 2 == 1 { v[n / 2] } else { 0.5 * (v[n / 2 - 1] + v[n / 2]) }
}

struct Pts<'a> {
    px: &'a [f64],
    pz: &'a [f64],
    py: Vec<f64>, // denoised heights
    pcl: &'a [u8],
    held: &'a [bool],
    grid: Grid,
}

impl<'a> Pts<'a> {
    /// the k nearest points (any class) strictly within r of (qx, qz): indices
    fn knn_within(&self, qx: f64, qz: f64, r: f64, k: usize, buf: &mut Vec<(f64, u32)>) {
        buf.clear();
        let (i0, i1, j0, j1) = self.grid.range(qx - r, qx + r, qz - r, qz + r);
        let r2 = r * r;
        for j in j0..j1 {
            for i in i0..i1 {
                for &n in self.grid.cell(j * self.grid.nx + i) {
                    let dx = self.px[n as usize] - qx;
                    let dz = self.pz[n as usize] - qz;
                    let d2 = dx * dx + dz * dz;
                    if d2 < r2 {
                        buf.push((d2, n));
                    }
                }
            }
        }
        if buf.len() > k {
            buf.select_nth_unstable_by(k - 1, |a, b| a.partial_cmp(b).unwrap());
            buf.truncate(k);
        }
    }
    /// rm9 `local_h`: median height of class-c points near (qx, qz): held points within r, 2r, 4r, then any class-c point
    /// within 1.5 m, 3 m (each time among the 64 nearest points of any class); NaN if none
    fn local_h(&self, qx: f64, qz: f64, c: u8, r: f64, buf: &mut Vec<(f64, u32)>) -> f64 {
        let mut vals: Vec<f64> = Vec::with_capacity(64);
        for &(rr, need_held) in &[(r, true), (2.0 * r, true), (4.0 * r, true), (1.5, false), (3.0, false)] {
            self.knn_within(qx, qz, rr, 64, buf);
            vals.clear();
            for &(_, n) in buf.iter() {
                let n = n as usize;
                if self.pcl[n] == c && (!need_held || self.held[n]) {
                    vals.push(self.py[n]);
                }
            }
            if !vals.is_empty() {
                return median(&mut vals);
            }
        }
        f64::NAN
    }
}

/// rm9 denoise: each point's height -> median of its own class's points among its 16 nearest within 0.4 m
fn denoise(px: &[f64], pz: &[f64], py: &[f64], pcl: &[u8], grid: &Grid) -> Vec<f64> {
    (0..px.len())
        .into_par_iter()
        .map_init(
            || (Vec::<(f64, u32)>::with_capacity(256), Vec::<f64>::with_capacity(16)),
            |(buf, vals), i| {
                buf.clear();
                let (qx, qz) = (px[i], pz[i]);
                let r = 0.4;
                let (i0, i1, j0, j1) = grid.range(qx - r, qx + r, qz - r, qz + r);
                for j in j0..j1 {
                    for ii in i0..i1 {
                        for &n in grid.cell(j * grid.nx + ii) {
                            let dx = px[n as usize] - qx;
                            let dz = pz[n as usize] - qz;
                            let d2 = dx * dx + dz * dz;
                            if d2 < r * r {
                                buf.push((d2, n));
                            }
                        }
                    }
                }
                if buf.len() > 16 {
                    buf.select_nth_unstable_by(15, |a, b| a.partial_cmp(b).unwrap());
                    buf.truncate(16);
                }
                vals.clear();
                for &(_, n) in buf.iter() {
                    if pcl[n as usize] == pcl[i] {
                        vals.push(py[n as usize]);
                    }
                }
                if vals.is_empty() { py[i] } else { median(vals) }
            },
        )
        .collect()
}

// ------------------------------------------------------------------------------------------------ the error kernel
/// rm9 `tri_eval`: every held point of the triangle's class inside it within tol? and the sum of (residual/tol)^2.
/// `tris` are vertex triples, `ys` their three heights, `cls` their classes.
fn tri_eval(pts: &Pts, xv: &[[f64; 2]], tris: &[[u32; 3]], ys: &[[f64; 3]], cls: &[u8], tol: f64) -> (bool, f64) {
    let mut ok = true;
    let mut sse = 0.0;
    for t in 0..tris.len() {
        let (a, b, c) = (xv[tris[t][0] as usize], xv[tris[t][1] as usize], xv[tris[t][2] as usize]);
        let (ax, az, bx, bz, cx, cz) = (a[0], a[1], b[0], b[1], c[0], c[1]);
        let det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if det.abs() < 1e-12 {
            continue;
        }
        let (i0, i1, j0, j1) = pts.grid.range(ax.min(bx).min(cx), ax.max(bx).max(cx), az.min(bz).min(cz), az.max(bz).max(cz));
        let yv = ys[t];
        for j in j0..j1 {
            for i in i0..i1 {
                for &n in pts.grid.cell(j * pts.grid.nx + i) {
                    let n = n as usize;
                    if !pts.held[n] || pts.pcl[n] != cls[t] {
                        continue;
                    }
                    let l1 = ((bz - cz) * (pts.px[n] - cx) + (cx - bx) * (pts.pz[n] - cz)) / det;
                    let l2 = ((cz - az) * (pts.px[n] - cx) + (ax - cx) * (pts.pz[n] - cz)) / det;
                    let l3 = 1.0 - l1 - l2;
                    if l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9 {
                        continue;
                    }
                    let r = l1 * yv[0] + l2 * yv[1] + l3 * yv[2] - pts.py[n];
                    if r.abs() > tol + 1e-9 {
                        ok = false;
                    }
                    sse += (r / tol) * (r / tol);
                }
            }
        }
    }
    (ok, sse)
}

/// points (from `cand`, a filter) inside triangle (a, b, c) by the same barycentric test as tri_eval
fn points_in_tri(pts: &Pts, a: [f64; 2], b: [f64; 2], c: [f64; 2], mut f: impl FnMut(usize, f64, f64, f64)) {
    let (ax, az, bx, bz, cx, cz) = (a[0], a[1], b[0], b[1], c[0], c[1]);
    let det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if det.abs() < 1e-12 {
        return;
    }
    let (i0, i1, j0, j1) = pts.grid.range(ax.min(bx).min(cx), ax.max(bx).max(cx), az.min(bz).min(cz), az.max(bz).max(cz));
    for j in j0..j1 {
        for i in i0..i1 {
            for &n in pts.grid.cell(j * pts.grid.nx + i) {
                let n = n as usize;
                let l1 = ((bz - cz) * (pts.px[n] - cx) + (cx - bx) * (pts.pz[n] - cz)) / det;
                let l2 = ((cz - az) * (pts.px[n] - cx) + (ax - cx) * (pts.pz[n] - cz)) / det;
                let l3 = 1.0 - l1 - l2;
                if l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9 {
                    continue;
                }
                f(n, l1, l2, l3);
            }
        }
    }
}

// ------------------------------------------------------------------------------------------------ incremental CDT
#[derive(Clone, Copy)]
struct Tri {
    v: [u32; 3],
    n: [i32; 3],     // neighbour across edge i = (v[i], v[i+1])
    c: [bool; 3],    // edge i is a constraint
}

#[inline]
fn co(p: [f64; 2]) -> robust::Coord<f64> {
    robust::Coord { x: p[0], y: p[1] }
}
#[inline]
fn orient_r(a: [f64; 2], b: [f64; 2], c: [f64; 2]) -> f64 {
    robust::orient2d(co(a), co(b), co(c))
}

struct Cdt {
    x: Vec<[f64; 2]>,
    t: Vec<Tri>,
    changed: Vec<bool>,
    changed_list: Vec<usize>,
    cons: HashSet<(u32, u32)>,
}

enum Loc {
    In(usize),
    OnEdge(usize, usize),
    OnVertex,
    Outside,
}

#[inline]
fn ek(a: u32, b: u32) -> (u32, u32) {
    if a < b { (a, b) } else { (b, a) }
}

impl Cdt {
    fn new(x: Vec<[f64; 2]>, tris: &[[u32; 3]], segs: &[[u32; 2]]) -> Cdt {
        let cons: HashSet<(u32, u32)> = segs.iter().map(|s| ek(s[0], s[1])).collect();
        let mut t: Vec<Tri> = tris
            .iter()
            .map(|f| {
                let mut v = *f;
                if orient_r(x[v[0] as usize], x[v[1] as usize], x[v[2] as usize]) < 0.0 {
                    v.swap(1, 2);
                }
                Tri { v, n: [-1; 3], c: [false; 3] }
            })
            .collect();
        let mut emap: std::collections::HashMap<(u32, u32), (usize, usize)> = std::collections::HashMap::with_capacity(t.len() * 3);
        for (k, tr) in t.iter().enumerate() {
            for i in 0..3 {
                emap.insert((tr.v[i], tr.v[(i + 1) % 3]), (k, i));
            }
        }
        for k in 0..t.len() {
            for i in 0..3 {
                let (a, b) = (t[k].v[i], t[k].v[(i + 1) % 3]);
                if let Some(&(k2, _)) = emap.get(&(b, a)) {
                    t[k].n[i] = k2 as i32;
                }
                t[k].c[i] = cons.contains(&ek(a, b));
            }
        }
        let n = t.len();
        Cdt { x, t, changed: vec![false; n], changed_list: Vec::new(), cons }
    }
    fn mark(&mut self, k: usize) {
        if k >= self.changed.len() {
            self.changed.resize(k + 1, false);
        }
        if !self.changed[k] {
            self.changed[k] = true;
            self.changed_list.push(k);
        }
    }
    fn clear_changed(&mut self) {
        for &k in &self.changed_list {
            self.changed[k] = false;
        }
        self.changed_list.clear();
    }
    fn classify(&self, k: usize, p: [f64; 2]) -> Option<Loc> {
        // Some(In / OnEdge / OnVertex) if p is in triangle k, None if outside
        let tr = &self.t[k];
        let mut zero = [false; 3];
        for i in 0..3 {
            let o = orient_r(self.x[tr.v[i] as usize], self.x[tr.v[(i + 1) % 3] as usize], p);
            if o < 0.0 {
                return None;
            }
            zero[i] = o == 0.0;
        }
        for i in 0..3 {
            let q = self.x[tr.v[i] as usize];
            if q[0] == p[0] && q[1] == p[1] {
                return Some(Loc::OnVertex);
            }
        }
        for i in 0..3 {
            if zero[i] {
                return Some(Loc::OnEdge(k, i));
            }
        }
        Some(Loc::In(k))
    }
    fn locate(&self, p: [f64; 2], hint: usize) -> Loc {
        let mut k = hint;
        let mut steps = 0usize;
        let mut rot = 0usize;
        'walk: while steps < 100_000 {
            steps += 1;
            let tr = &self.t[k];
            for ii in 0..3 {
                let i = (ii + rot) % 3;
                let o = orient_r(self.x[tr.v[i] as usize], self.x[tr.v[(i + 1) % 3] as usize], p);
                if o < 0.0 {
                    if tr.n[i] < 0 {
                        break 'walk;
                    }
                    k = tr.n[i] as usize;
                    rot = (rot + 1) % 3;
                    continue 'walk;
                }
            }
            if let Some(l) = self.classify(k, p) {
                return l;
            }
            break;
        }
        // (the walk left the mesh at a concavity: brute force)
        for k in 0..self.t.len() {
            if let Some(l) = self.classify(k, p) {
                return l;
            }
        }
        Loc::Outside
    }
    fn set_back(&mut self, nb: i32, a: u32, b: u32, newk: usize) {
        // neighbour nb has edge (b, a); point it at newk
        if nb < 0 {
            return;
        }
        let tr = &mut self.t[nb as usize];
        for i in 0..3 {
            if tr.v[i] == b && tr.v[(i + 1) % 3] == a {
                tr.n[i] = newk as i32;
                return;
            }
        }
    }
    fn rot(tr: &Tri, i: usize) -> Tri {
        // rotate so that edge i becomes edge 0
        let mut o = *tr;
        for j in 0..3 {
            o.v[j] = tr.v[(i + j) % 3];
            o.n[j] = tr.n[(i + j) % 3];
            o.c[j] = tr.c[(i + j) % 3];
        }
        o
    }
    fn push_tri(&mut self, tr: Tri) -> usize {
        self.t.push(tr);
        let k = self.t.len() - 1;
        self.mark(k);
        k
    }
    /// insert vertex vi (already in self.x) located near triangle `hint`; false if it coincides with a vertex/outside
    fn insert(&mut self, vi: u32, hint: usize) -> bool {
        let p = self.x[vi as usize];
        let mut stack: Vec<(usize, usize)> = Vec::new();
        match self.locate(p, hint) {
            Loc::Outside | Loc::OnVertex => return false,
            Loc::In(k) => {
                let tr = self.t[k];
                let [a, b, c] = tr.v;
                let k1 = self.push_tri(Tri { v: [b, c, vi], n: [tr.n[1], -1, k as i32], c: [tr.c[1], false, false] });
                let k2 = self.push_tri(Tri { v: [c, a, vi], n: [tr.n[2], k as i32, k1 as i32], c: [tr.c[2], false, false] });
                self.t[k1].n[1] = k2 as i32;
                self.t[k] = Tri { v: [a, b, vi], n: [tr.n[0], k1 as i32, k2 as i32], c: [tr.c[0], false, false] };
                self.mark(k);
                self.set_back(tr.n[1], b, c, k1);
                self.set_back(tr.n[2], c, a, k2);
                stack.extend_from_slice(&[(k, 0), (k1, 0), (k2, 0)]);
            }
            Loc::OnEdge(k, i) => {
                let t0 = Self::rot(&self.t[k], i);
                let [a, b, c] = t0.v;
                let con = t0.c[0];
                let u = t0.n[0];
                if con {
                    self.cons.remove(&ek(a, b));
                    self.cons.insert(ek(a, vi));
                    self.cons.insert(ek(vi, b));
                }
                // t_A = (a, p, c) in slot k; t_B = (p, b, c) new
                let kb = self.push_tri(Tri { v: [vi, b, c], n: [-1, t0.n[1], k as i32], c: [con, t0.c[1], false] });
                self.t[k] = Tri { v: [a, vi, c], n: [-1, kb as i32, t0.n[2]], c: [con, false, t0.c[2]] };
                self.mark(k);
                self.set_back(t0.n[1], b, c, kb);
                stack.push((k, 2));
                stack.push((kb, 1));
                if u >= 0 {
                    let uu = u as usize;
                    let j = (0..3).find(|&j| self.t[uu].v[j] == b && self.t[uu].v[(j + 1) % 3] == a).unwrap();
                    let u0 = Self::rot(&self.t[uu], j);
                    let d = u0.v[2];
                    // u_A = (b, p, d) in slot u; u_B = (p, a, d) new
                    let ub = self.push_tri(Tri { v: [vi, a, d], n: [k as i32, u0.n[1], uu as i32], c: [con, u0.c[1], false] });
                    self.t[uu] = Tri { v: [b, vi, d], n: [kb as i32, ub as i32, u0.n[2]], c: [con, false, u0.c[2]] };
                    self.mark(uu);
                    self.set_back(u0.n[1], a, d, ub);
                    self.t[k].n[0] = ub as i32;
                    self.t[kb].n[0] = uu as i32;
                    stack.push((uu, 2));
                    stack.push((ub, 1));
                }
            }
        }
        // Lawson flips: the apex at (i + 2) % 3 is always the new vertex
        while let Some((k, i)) = stack.pop() {
            let tr = self.t[k];
            let u = tr.n[i];
            if u < 0 || tr.c[i] {
                continue;
            }
            let (a, b, pp) = (tr.v[i], tr.v[(i + 1) % 3], tr.v[(i + 2) % 3]);
            let uu = u as usize;
            let j = match (0..3).find(|&j| self.t[uu].v[j] == b && self.t[uu].v[(j + 1) % 3] == a) {
                Some(j) => j,
                None => continue,
            };
            let ut = self.t[uu];
            let d = ut.v[(j + 2) % 3];
            let (xa, xb, xp, xd) = (self.x[a as usize], self.x[b as usize], self.x[pp as usize], self.x[d as usize]);
            if robust::incircle(co(xa), co(xb), co(xp), co(xd)) <= 0.0 {
                continue;
            }
            if orient_r(xp, xa, xd) <= 0.0 || orient_r(xp, xd, xb) <= 0.0 {
                continue;
            }
            let (x1, x2) = (tr.n[(i + 1) % 3], tr.n[(i + 2) % 3]);
            let (cx1, cx2) = (tr.c[(i + 1) % 3], tr.c[(i + 2) % 3]);
            let (y1, y2) = (ut.n[(j + 1) % 3], ut.n[(j + 2) % 3]);
            let (cy1, cy2) = (ut.c[(j + 1) % 3], ut.c[(j + 2) % 3]);
            // new k = (pp, a, d), new u = (pp, d, b)
            self.t[k] = Tri { v: [pp, a, d], n: [x2, y1, uu as i32], c: [cx2, cy1, false] };
            self.t[uu] = Tri { v: [pp, d, b], n: [k as i32, y2, x1], c: [false, cy2, cx1] };
            self.set_back(y1, a, d, k);
            self.set_back(x1, b, pp, uu);
            self.mark(k);
            self.mark(uu);
            stack.push((k, 1));
            stack.push((uu, 1));
        }
        true
    }
}

// ------------------------------------------------------------------------------------------------ the level mesher
struct Out {
    x: Vec<[f64; 2]>,
    y: Vec<[f64; 4]>,
    tf: Vec<[u32; 3]>,
    tcf: Vec<u8>,
    res: Vec<f64>,
    py: Vec<f64>,
    okf: bool,
    n_ins: (usize, usize),
    hist: Vec<usize>,
    bad_ins: Vec<usize>,
    passes: Vec<(usize, usize, usize)>,
    secs: [f64; 4],
}

struct ClsMap<'a> {
    m: &'a [u8],
    h: usize,
    w: usize,
    x0: f64,
    z0: f64,
    res: f64,
}
impl<'a> ClsMap<'a> {
    fn at(&self, x: f64, z: f64) -> u8 {
        let i = (((x - self.x0) / self.res) as i64).clamp(0, self.w as i64 - 1) as usize;
        let j = (((z - self.z0) / self.res) as i64).clamp(0, self.h as i64 - 1) as usize;
        self.m[j * self.w + i]
    }
}

#[allow(clippy::too_many_arguments)]
fn mesh(
    px: &[f64], pz: &[f64], py_raw: &[f64], pcl: &[u8], held: &[bool], xv0: Vec<[f64; 2]>, t0: &[[u32; 3]], s0: &[[u32; 2]],
    nb: usize, cm: &ClsMap, tol: f64, gr: f64, max_rounds: usize, decimate: bool,
) -> Out {
    let tm = std::time::Instant::now();
    let mut secs = [0.0; 4];
    let grid = Grid::new(px, pz, gr);
    let py = denoise(px, pz, py_raw, pcl, &grid);
    let pts = Pts { px, pz, py, pcl, held, grid };
    let np_ = px.len();
    let n0 = xv0.len();
    // heights of the initial (boundary + Steiner) vertices, per class (r = 0.5)
    let yb: Vec<[f64; 4]> = (0..n0)
        .into_par_iter()
        .map_init(Vec::new, |buf, v| {
            let mut o = [f64::NAN; 4];
            for c in 0..4 {
                o[c] = pts.local_h(xv0[v][0], xv0[v][1], c as u8 + 1, 0.5, buf);
            }
            o
        })
        .collect();
    let mut yins: Vec<f64> = Vec::new();
    let hgt = |v: u32, c: u8, yins: &Vec<f64>| -> f64 {
        let v = v as usize;
        if v < n0 { yb[v][(c - 1) as usize] } else { yins[v - n0] }
    };
    let mut cdt = Cdt::new(xv0, t0, s0);
    let centroid_cls = |cdt: &Cdt, k: usize| -> u8 {
        let tr = &cdt.t[k];
        let (a, b, c) = (cdt.x[tr.v[0] as usize], cdt.x[tr.v[1] as usize], cdt.x[tr.v[2] as usize]);
        cm.at((a[0] + b[0] + c[0]) / 3.0, (a[1] + b[1] + c[1]) / 3.0)
    };
    let mut tcls: Vec<u8> = (0..cdt.t.len()).map(|k| centroid_cls(&cdt, k)).collect();
    secs[0] = tm.elapsed().as_secs_f64();

    // ---- locate every held point (slot = triangle, -1 outside the triangulation), and its error
    let mut slot = vec![-1i32; np_];
    let mut err = vec![0.0f64; np_];
    let locate_into = |cdt: &Cdt, tris: &[usize], want: &(dyn Fn(usize) -> bool + Sync)| -> Vec<(usize, u32)> {
        // (point, triangle) pairs, first triangle in `tris` order wins
        let found: Vec<Vec<u32>> = tris
            .par_iter()
            .map(|&k| {
                let tr = &cdt.t[k];
                let mut o = Vec::new();
                points_in_tri(&pts, cdt.x[tr.v[0] as usize], cdt.x[tr.v[1] as usize], cdt.x[tr.v[2] as usize], |n, _, _, _| {
                    if want(n) {
                        o.push(n as u32)
                    }
                });
                o
            })
            .collect();
        let mut seen: HashSet<u32> = HashSet::new();
        let mut out = Vec::new();
        for (ii, f) in found.iter().enumerate() {
            for &n in f {
                if seen.insert(n) {
                    out.push((n as usize, tris[ii] as u32));
                }
            }
        }
        out
    };
    let point_err = |cdt: &Cdt, tcls: &[u8], yins: &Vec<f64>, n: usize, k: usize| -> f64 {
        if tcls[k] != pts.pcl[n] {
            return -1.0; // (not counted: other class)
        }
        let tr = &cdt.t[k];
        let (a, b, c) = (cdt.x[tr.v[0] as usize], cdt.x[tr.v[1] as usize], cdt.x[tr.v[2] as usize]);
        let det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
        let l1 = ((b[1] - c[1]) * (pts.px[n] - c[0]) + (c[0] - b[0]) * (pts.pz[n] - c[1])) / det;
        let l2 = ((c[1] - a[1]) * (pts.px[n] - c[0]) + (a[0] - c[0]) * (pts.pz[n] - c[1])) / det;
        let cl = tcls[k];
        let zi = l1 * hgt(tr.v[0], cl, yins) + l2 * hgt(tr.v[1], cl, yins) + (1.0 - l1 - l2) * hgt(tr.v[2], cl, yins);
        let e = (zi - pts.py[n]).abs();
        if e.is_finite() { e } else { 0.0 }
    };
    {
        let all: Vec<usize> = (0..cdt.t.len()).collect();
        for (n, k) in locate_into(&cdt, &all, &|n| held[n]) {
            slot[n] = k as i32;
        }
    }
    let tracked: Vec<usize> = (0..np_).filter(|&n| slot[n] >= 0).collect();
    {
        let e: Vec<f64> = tracked.par_iter().map(|&n| point_err(&cdt, &tcls, &yins, n, slot[n] as usize)).collect();
        for (ii, &n) in tracked.iter().enumerate() {
            err[n] = e[ii];
        }
    }
    secs[1] = tm.elapsed().as_secs_f64();

    // ---- greedy insertion rounds
    let mut hist: Vec<usize> = Vec::new();
    for rnd in 0..max_rounds {
        let mut worst: std::collections::BTreeMap<usize, (f64, usize)> = std::collections::BTreeMap::new();
        let mut nbad = 0usize;
        for &n in &tracked {
            let e = err[n];
            if e > tol {
                nbad += 1;
                let k = slot[n] as usize;
                let w = worst.entry(k).or_insert((e, n));
                if e > w.0 {
                    *w = (e, n);
                }
            }
        }
        hist.push(nbad);
        let hl = hist.len();
        if nbad == 0 || (hl > 2 && hist[hl - 1] as f64 >= 0.9 * hist[hl - 3] as f64) || rnd == max_rounds - 1 {
            break;
        }
        cdt.clear_changed();
        let picks: Vec<(usize, usize)> = worst.iter().map(|(&k, &(_, n))| (k, n)).collect();
        let newh: Vec<f64> = picks
            .par_iter()
            .map_init(Vec::new, |b, &(_, n)| {
                let h = pts.local_h(px[n], pz[n], pcl[n], 0.3, b);
                if h.is_finite() { h } else { pts.py[n] }
            })
            .collect();
        for (ii, &(k, n)) in picks.iter().enumerate() {
            let vi = cdt.x.len() as u32;
            cdt.x.push([px[n], pz[n]]);
            yins.push(newh[ii]);
            cdt.insert(vi, k);
        }
        // classes of the changed triangles, then re-locate + re-check the points that were in them
        tcls.resize(cdt.t.len(), 0);
        let ch: Vec<usize> = cdt.changed_list.clone();
        for &k in &ch {
            tcls[k] = centroid_cls(&cdt, k);
        }
        let chm = &cdt.changed;
        let moved: Vec<usize> = tracked.iter().copied().filter(|&n| chm[slot[n] as usize]).collect();
        let mut want = vec![false; np_];
        for &n in &moved {
            want[n] = true;
            slot[n] = -2;
        }
        for (n, k) in locate_into(&cdt, &ch, &|n| want[n]) {
            slot[n] = k as i32;
        }
        for &n in &moved {
            if slot[n] == -2 {
                // (numerically missed by the barycentric test: walk)
                slot[n] = match cdt.locate([px[n], pz[n]], ch[0]) {
                    Loc::In(k) | Loc::OnEdge(k, _) => k as i32,
                    _ => -1,
                };
                if slot[n] == -2 || slot[n] == -1 {
                    slot[n] = ch[0] as i32;
                }
            }
        }
        let e: Vec<f64> = moved.par_iter().map(|&n| point_err(&cdt, &tcls, &yins, n, slot[n] as usize)).collect();
        for (ii, &n) in moved.iter().enumerate() {
            err[n] = e[ii];
        }
    }
    let bad_ins: Vec<usize> = tracked.iter().copied().filter(|&n| err[n] > tol).collect();
    secs[2] = tm.elapsed().as_secs_f64();

    // ---- the domain mesh after insertion; per-class vertex heights (only for classes a vertex's triangles carry)
    let xv = cdt.x.clone();
    let nv = xv.len();
    let mut tl: Vec<[u32; 3]> = Vec::new();
    let mut tc: Vec<u8> = Vec::new();
    for k in 0..cdt.t.len() {
        if tcls[k] > 0 {
            tl.push(cdt.t[k].v);
            tc.push(tcls[k]);
        }
    }
    let n_ins = (nv, tl.len());
    let mut ycl = vec![[f64::NAN; 4]; nv];
    for (k, f) in tl.iter().enumerate() {
        for &v in f {
            ycl[v as usize][(tc[k] - 1) as usize] = hgt(v, tc[k], &yins);
        }
    }
    let cons = cdt.cons.clone();
    drop(cdt);

    // ---- removal + flips (rm9 try_collapse / try_flip, same acceptance rules)
    let ntl = tl.len();
    let mut alive = vec![true; ntl];
    let mut star: Vec<Vec<u32>> = vec![Vec::new(); nv];
    for (k, f) in tl.iter().enumerate() {
        for &v in f {
            star[v as usize].push(k as u32);
        }
    }
    let orient = |f: &[u32; 3]| -> f64 {
        let (a, b, c) = (xv[f[0] as usize], xv[f[1] as usize], xv[f[2] as usize]);
        (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    };
    let ev = |fs: &[[u32; 3]], cs: &[u8], ycl: &Vec<[f64; 4]>| -> (bool, f64) {
        let mut ys = Vec::with_capacity(fs.len());
        for (i, f) in fs.iter().enumerate() {
            let c = (cs[i] - 1) as usize;
            let y = [ycl[f[0] as usize][c], ycl[f[1] as usize][c], ycl[f[2] as usize][c]];
            if !y.iter().all(|h| h.is_finite()) {
                return (false, 1e18);
            }
            ys.push(y);
        }
        tri_eval(&pts, &xv, fs, &ys, cs, tol)
    };
    fn sremove(s: &mut Vec<u32>, k: u32) {
        if let Some(p) = s.iter().position(|&x| x == k) {
            s.swap_remove(p);
        }
    }
    fn sadd(s: &mut Vec<u32>, k: u32) {
        if !s.contains(&k) {
            s.push(k);
        }
    }
    let mut dirty: HashSet<u32> = (0..ntl as u32).collect();
    let mut passes = Vec::new();
    for _ps in 0..(if decimate { 12 } else { 0 }) {
        let mut work: Vec<u32> = dirty.drain().collect();
        work.sort_unstable();
        let mut nfl = 0usize;
        for &k1 in &work {
            let k1 = k1 as usize;
            if !alive[k1] {
                continue;
            }
            let f = tl[k1];
            for &(a, b) in &[(f[0], f[1]), (f[1], f[2]), (f[2], f[0])] {
                if cons.contains(&ek(a, b)) || !alive[k1] || !tl[k1].contains(&a) || !tl[k1].contains(&b) {
                    continue;
                }
                // try_flip(k1, a, b)
                let k2s: Vec<u32> = star[a as usize].iter().copied().filter(|k| star[b as usize].contains(k) && alive[*k as usize] && *k as usize != k1).collect();
                if k2s.len() != 1 {
                    continue;
                }
                let k2 = k2s[0] as usize;
                if tc[k1] != tc[k2] {
                    continue;
                }
                let c1 = *tl[k1].iter().find(|&&w| w != a && w != b).unwrap();
                let c2 = *tl[k2].iter().find(|&&w| w != a && w != b).unwrap();
                if cons.contains(&ek(c1, c2)) {
                    continue;
                }
                let sgn = orient(&tl[k1]).signum();
                let (oa, ob) = (orient(&[c1, c2, a]), orient(&[c1, c2, b]));
                if oa * ob >= 0.0 || oa.abs() < 1e-6 || ob.abs() < 1e-6 {
                    continue;
                }
                let g1 = if oa.signum() == sgn { [c1, c2, a] } else { [c2, c1, a] };
                let g2 = if ob.signum() == sgn { [c1, c2, b] } else { [c2, c1, b] };
                let (_, o_s) = ev(&[tl[k1], tl[k2]], &[tc[k1], tc[k2]], &ycl);
                let (n_ok, n_s) = ev(&[g1, g2], &[tc[k1], tc[k2]], &ycl);
                if !n_ok || n_s >= o_s * 0.97 {
                    continue;
                }
                for &(kk, g) in &[(k1, g1), (k2, g2)] {
                    for &w in &tl[kk] {
                        sremove(&mut star[w as usize], kk as u32);
                    }
                    tl[kk] = g;
                    for &w in &g {
                        sadd(&mut star[w as usize], kk as u32);
                    }
                    dirty.insert(kk as u32);
                }
                nfl += 1;
                break;
            }
        }
        let mut verts: Vec<u32> = {
            let mut s: HashSet<u32> = HashSet::new();
            for &k in work.iter().chain(dirty.iter()) {
                if alive[k as usize] {
                    for &v in &tl[k as usize] {
                        if v as usize >= nb {
                            s.insert(v);
                        }
                    }
                }
            }
            s.into_iter().collect()
        };
        verts.sort_unstable_by_key(|&v| (star[v as usize].len(), v));
        let mut nrem = 0usize;
        for &v in &verts {
            let vu = v as usize;
            if star[vu].is_empty() {
                continue;
            }
            // try_collapse(v)
            let ks: Vec<u32> = star[vu].iter().copied().filter(|&k| alive[k as usize]).collect();
            if ks.is_empty() {
                continue;
            }
            let mut nbrs: Vec<u32> = Vec::new();
            for &k in &ks {
                for &w in &tl[k as usize] {
                    if w != v && !nbrs.contains(&w) {
                        nbrs.push(w);
                    }
                }
            }
            let d = |u: u32| -> f64 { (xv[u as usize][0] - xv[vu][0]).hypot(xv[u as usize][1] - xv[vu][1]) };
            nbrs.sort_by(|&p, &q| d(p).partial_cmp(&d(q)).unwrap().then(p.cmp(&q)));
            for &u in &nbrs {
                let mut new: Vec<(usize, [u32; 3])> = Vec::new();
                let mut okk = true;
                for &k in &ks {
                    let f = tl[k as usize];
                    if f.contains(&u) {
                        continue;
                    }
                    let g = [if f[0] == v { u } else { f[0] }, if f[1] == v { u } else { f[1] }, if f[2] == v { u } else { f[2] }];
                    let (o1, o0) = (orient(&g), orient(&f));
                    if o1 * o0 <= 0.0 || o1.abs() < 1e-6 {
                        okk = false;
                        break;
                    }
                    if !ycl[u as usize][(tc[k as usize] - 1) as usize].is_finite() {
                        okk = false;
                        break;
                    }
                    new.push((k as usize, g));
                }
                if !okk {
                    continue;
                }
                if !new.is_empty() {
                    let fs: Vec<[u32; 3]> = new.iter().map(|x| x.1).collect();
                    let cs: Vec<u8> = new.iter().map(|x| tc[x.0]).collect();
                    if !ev(&fs, &cs, &ycl).0 {
                        continue;
                    }
                }
                for &k in &ks {
                    let ku = k as usize;
                    if tl[ku].contains(&u) {
                        alive[ku] = false;
                        for &w in &tl[ku].clone() {
                            sremove(&mut star[w as usize], k);
                        }
                    }
                }
                for &(k, g) in &new {
                    tl[k] = g;
                    sadd(&mut star[u as usize], k as u32);
                    dirty.insert(k as u32);
                }
                for &k in &star[u as usize] {
                    dirty.insert(k);
                }
                star[vu].clear();
                nrem += 1;
                break;
            }
        }
        passes.push((nfl, nrem, alive.iter().filter(|&&a| a).count()));
        if dirty.is_empty() {
            break;
        }
    }
    secs[3] = tm.elapsed().as_secs_f64();

    // ---- final: all held points within tol? residual of every held point (NaN where not checked)
    let mut tf: Vec<[u32; 3]> = Vec::new();
    let mut tcf: Vec<u8> = Vec::new();
    for k in 0..ntl {
        if alive[k] {
            tf.push(tl[k]);
            tcf.push(tc[k]);
        }
    }
    let okf = tf
        .par_chunks(256)
        .zip(tcf.par_chunks(256))
        .map(|(fs, cs)| ev(fs, cs, &ycl).0)
        .reduce(|| true, |a, b| a && b);
    let keep: Vec<usize> = (0..tf.len())
        .filter(|&k| {
            let f = tf[k];
            let (a, b, c) = (xv[f[0] as usize], xv[f[1] as usize], xv[f[2] as usize]);
            0.5 * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])).abs() > 1e-6
        })
        .collect();
    let tf: Vec<[u32; 3]> = keep.iter().map(|&k| tf[k]).collect();
    let tcf: Vec<u8> = keep.iter().map(|&k| tcf[k]).collect();
    let found: Vec<Vec<(u32, f64)>> = (0..tf.len())
        .into_par_iter()
        .map(|k| {
            let f = tf[k];
            let c = tcf[k];
            let y = [ycl[f[0] as usize][(c - 1) as usize], ycl[f[1] as usize][(c - 1) as usize], ycl[f[2] as usize][(c - 1) as usize]];
            let mut o = Vec::new();
            points_in_tri(&pts, xv[f[0] as usize], xv[f[1] as usize], xv[f[2] as usize], |n, l1, l2, l3| {
                if held[n] {
                    let r = if pts.pcl[n] == c { l1 * y[0] + l2 * y[1] + l3 * y[2] - pts.py[n] } else { f64::NAN };
                    o.push((n as u32, r));
                }
            });
            o
        })
        .collect();
    let mut res = vec![f64::NAN; np_];
    let mut done = vec![false; np_];
    for f in &found {
        for &(n, r) in f {
            if !done[n as usize] {
                done[n as usize] = true;
                res[n as usize] = r;
            }
        }
    }
    Out { x: xv, y: ycl, tf, tcf, res, py: pts.py, okf, n_ins, hist, bad_ins, passes, secs }
}

#[pyfunction]
#[pyo3(signature = (px, pz, py, pcl, held, xv, tris, segs, nb, clsmap, cm_x0, cm_z0, cm_res, tol=0.05, gr=0.5, max_rounds=60, decimate=true))]
#[allow(clippy::too_many_arguments)]
fn mesh_level<'py>(
    py_: Python<'py>, px: PyReadonlyArray1<f64>, pz: PyReadonlyArray1<f64>, py: PyReadonlyArray1<f64>, pcl: PyReadonlyArray1<u8>,
    held: PyReadonlyArray1<bool>, xv: PyReadonlyArray2<f64>, tris: PyReadonlyArray2<i64>, segs: PyReadonlyArray2<i64>, nb: usize,
    clsmap: PyReadonlyArray2<u8>, cm_x0: f64, cm_z0: f64, cm_res: f64, tol: f64, gr: f64, max_rounds: usize, decimate: bool,
) -> PyResult<Bound<'py, PyDict>> {
    let px = px.as_slice()?.to_vec();
    let pz = pz.as_slice()?.to_vec();
    let pyv = py.as_slice()?.to_vec();
    let pcl = pcl.as_slice()?.to_vec();
    let held = held.as_slice()?.to_vec();
    let xa = xv.as_array();
    let xv0: Vec<[f64; 2]> = (0..xa.nrows()).map(|i| [xa[[i, 0]], xa[[i, 1]]]).collect();
    let ta = tris.as_array();
    let t0: Vec<[u32; 3]> = (0..ta.nrows()).map(|i| [ta[[i, 0]] as u32, ta[[i, 1]] as u32, ta[[i, 2]] as u32]).collect();
    let sa = segs.as_array();
    let s0: Vec<[u32; 2]> = (0..sa.nrows()).map(|i| [sa[[i, 0]] as u32, sa[[i, 1]] as u32]).collect();
    let ca = clsmap.as_array();
    let (h, w) = (ca.nrows(), ca.ncols());
    let cmv: Vec<u8> = ca.iter().copied().collect();
    let o = py_.allow_threads(|| {
        let cm = ClsMap { m: &cmv, h, w, x0: cm_x0, z0: cm_z0, res: cm_res };
        mesh(&px, &pz, &pyv, &pcl, &held, xv0, &t0, &s0, nb, &cm, tol, gr, max_rounds, decimate)
    });
    let d = PyDict::new(py_);
    let nv = o.x.len();
    let xf: Vec<f64> = o.x.iter().flat_map(|p| p.iter().copied()).collect();
    let yf: Vec<f64> = o.y.iter().flat_map(|p| p.iter().copied()).collect();
    let tff: Vec<i64> = o.tf.iter().flat_map(|f| f.iter().map(|&v| v as i64)).collect();
    let nt = o.tf.len();
    d.set_item("X", xf.into_pyarray(py_).reshape([nv, 2])?)?;
    d.set_item("Y", yf.into_pyarray(py_).reshape([nv, 4])?)?;
    d.set_item("T", tff.into_pyarray(py_).reshape([nt, 3])?)?;
    d.set_item("tc", o.tcf.iter().map(|&c| c as i64).collect::<Vec<i64>>().into_pyarray(py_))?;
    d.set_item("res", o.res.into_pyarray(py_))?;
    d.set_item("py", o.py.into_pyarray(py_))?;
    d.set_item("ok", o.okf)?;
    d.set_item("n_ins", o.n_ins)?;
    d.set_item("hist", o.hist)?;
    d.set_item("bad_ins", o.bad_ins)?;
    d.set_item("passes", o.passes)?;
    d.set_item("secs", o.secs.to_vec())?;
    Ok(d)
}

/// per-cell order statistics, exactly as rm9's lexsort idiom: for every cell with points, the value at sorted index
/// int(count * f) (clipped to count - 1) for each fraction f; NaN where a cell has no points. Returns (ncells, len(fracs)).
#[pyfunction]
fn cell_quantiles<'py>(py_: Python<'py>, key: PyReadonlyArray1<i64>, y: PyReadonlyArray1<f64>, ncells: usize, fracs: Vec<f64>) -> PyResult<Bound<'py, numpy::PyArray2<f64>>> {
    let key = key.as_slice()?.to_vec();
    let y = y.as_slice()?.to_vec();
    let nf = fracs.len();
    let out = py_.allow_threads(|| {
        let mut cnt = vec![0usize; ncells + 1];
        for &k in &key {
            cnt[k as usize + 1] += 1;
        }
        for c in 0..ncells {
            cnt[c + 1] += cnt[c];
        }
        let mut fill = cnt.clone();
        let mut vals = vec![0.0f64; y.len()];
        for (i, &k) in key.iter().enumerate() {
            vals[fill[k as usize]] = y[i];
            fill[k as usize] += 1;
        }
        let mut out = vec![f64::NAN; ncells * nf];
        // cells in parallel: split the value array at cell boundaries
        let mut slices: Vec<(usize, &mut [f64])> = Vec::new();
        let mut rest: &mut [f64] = &mut vals;
        for c in 0..ncells {
            let n = cnt[c + 1] - cnt[c];
            let (a, b) = rest.split_at_mut(n);
            if n > 0 {
                slices.push((c, a));
            }
            rest = b;
        }
        let res: Vec<(usize, Vec<f64>)> = slices
            .into_par_iter()
            .map(|(c, v)| {
                v.sort_by(|a, b| a.partial_cmp(b).unwrap());
                let n = v.len();
                (c, fracs.iter().map(|&f| v[((n as f64 * f) as usize).min(n - 1)]).collect())
            })
            .collect();
        for (c, q) in res {
            out[c * nf..(c + 1) * nf].copy_from_slice(&q);
        }
        out
    });
    Ok(out.into_pyarray(py_).reshape([ncells, nf])?)
}

/// rm9's `bdist > BLUR` without the distance transform: a point is held unless a material-edge cell (a cell of class
/// 1..4 with a 4-neighbour of another class, or on the raster border) lies within sqrt(r2max) cells of its cell.
#[pyfunction]
fn held_mask<'py>(py_: Python<'py>, cls: PyReadonlyArray2<u8>, fi: PyReadonlyArray1<i64>, fj: PyReadonlyArray1<i64>, r2max: i64) -> PyResult<Bound<'py, numpy::PyArray1<bool>>> {
    let ca = cls.as_array();
    let (h, w) = (ca.nrows(), ca.ncols());
    let cm: Vec<u8> = ca.iter().copied().collect();
    let fi = fi.as_slice()?.to_vec();
    let fj = fj.as_slice()?.to_vec();
    let out = py_.allow_threads(|| {
        let edge: Vec<bool> = (0..h * w)
            .into_par_iter()
            .map(|g| {
                let c = cm[g];
                if c == 0 {
                    return false;
                }
                let (j, i) = (g / w, g % w);
                if i == 0 || j == 0 || i == w - 1 || j == h - 1 {
                    return true;
                }
                cm[g - 1] != c || cm[g + 1] != c || cm[g - w] != c || cm[g + w] != c
            })
            .collect();
        let r = (r2max as f64).sqrt().floor() as i64;
        let offs: Vec<(i64, i64)> = (-r..=r).flat_map(|dj| (-r..=r).map(move |di| (dj, di))).filter(|&(dj, di)| dj * dj + di * di <= r2max).collect();
        (0..fi.len())
            .into_par_iter()
            .map(|n| {
                let (i, j) = (fi[n], fj[n]);
                !offs.iter().any(|&(dj, di)| {
                    let (jj, ii) = (j + dj, i + di);
                    jj >= 0 && ii >= 0 && (jj as usize) < h && (ii as usize) < w && edge[jj as usize * w + ii as usize]
                })
            })
            .collect::<Vec<bool>>()
    });
    Ok(out.into_pyarray(py_))
}

/// the kerb-finding surface points on a 1 m grid; `kerb_offsets` = rm9 snap_kerbs' per-sample profile gather + _step_fit
#[pyclass]
struct PointGrid {
    px: Vec<f64>,
    pz: Vec<f64>,
    py: Vec<f64>,
    grid: Grid,
}

#[pymethods]
impl PointGrid {
    #[new]
    fn new(px: PyReadonlyArray1<f64>, pz: PyReadonlyArray1<f64>, py: PyReadonlyArray1<f64>) -> PyResult<Self> {
        let px = px.as_slice()?.to_vec();
        let pz = pz.as_slice()?.to_vec();
        let py = py.as_slice()?.to_vec();
        let grid = Grid::new(&px, &pz, 1.0);
        Ok(PointGrid { px, pz, py, grid })
    }
    /// per sample (a: point, t: unit tangent, n: unit normal, good): skip unless >= 20 points within 2.6 m; profile =
    /// points with |w| < 0.5, |u| < 2.5 (u along n, w along t); the best step offset in lo..hi (NaN if none)
    #[allow(clippy::too_many_arguments)]
    fn kerb_offsets<'py>(&self, py_: Python<'py>, a: PyReadonlyArray2<f64>, t: PyReadonlyArray2<f64>, n: PyReadonlyArray2<f64>, good: PyReadonlyArray1<bool>, lo: f64, hi: f64, step: f64) -> PyResult<Bound<'py, numpy::PyArray1<f64>>> {
        let (a, t, n) = (a.as_array().to_owned(), t.as_array().to_owned(), n.as_array().to_owned());
        let good = good.as_slice()?.to_vec();
        let out: Vec<f64> = py_.allow_threads(|| {
            (0..good.len())
                .into_par_iter()
                .map(|s| {
                    if !good[s] {
                        return f64::NAN;
                    }
                    let (ax, az) = (a[[s, 0]], a[[s, 1]]);
                    let (i0, i1, j0, j1) = self.grid.range(ax - 2.6, ax + 2.6, az - 2.6, az + 2.6);
                    let mut cnt = 0usize;
                    let mut uu: Vec<f64> = Vec::new();
                    let mut hh: Vec<f64> = Vec::new();
                    for j in j0..j1 {
                        for i in i0..i1 {
                            for &q in self.grid.cell(j * self.grid.nx + i) {
                                let q = q as usize;
                                let (rx, rz) = (self.px[q] - ax, self.pz[q] - az);
                                if rx * rx + rz * rz <= 2.6 * 2.6 {
                                    cnt += 1;
                                }
                                let u = rx * n[[s, 0]] + rz * n[[s, 1]];
                                let w = rx * t[[s, 0]] + rz * t[[s, 1]];
                                if w.abs() < 0.5 && u.abs() < 2.5 {
                                    uu.push(u);
                                    hh.push(self.py[q]);
                                }
                            }
                        }
                    }
                    if cnt < 20 {
                        return f64::NAN;
                    }
                    step_fit_one(&uu, &hh, lo, hi, step)
                })
                .collect()
        });
        Ok(out.into_pyarray(py_))
    }
}

fn step_fit_one(u: &[f64], h: &[f64], lo: f64, hi: f64, step: f64) -> f64 {
    let ng = ((hi - lo) / step).round() as usize + 1;
    let (mut l, mut r): (Vec<f64>, Vec<f64>) = (Vec::new(), Vec::new());
    let mut best = -1e9;
    let mut bu = f64::NAN;
    let std = |v: &[f64]| {
        let m = v.iter().sum::<f64>() / v.len() as f64;
        (v.iter().map(|x| (x - m) * (x - m)).sum::<f64>() / v.len() as f64).sqrt()
    };
    for gi in 0..ng {
        let u0 = lo + gi as f64 * step;
        l.clear();
        r.clear();
        for i in 0..u.len() {
            if u[i] < u0 - 0.1 && u[i] > u0 - 1.0 {
                l.push(h[i]);
            } else if u[i] > u0 + 0.1 && u[i] < u0 + 1.0 {
                r.push(h[i]);
            }
        }
        if l.len() < 4 || r.len() < 4 {
            continue;
        }
        let (sl, sr) = (std(&l), std(&r));
        let d = median(&mut r) - median(&mut l);
        if (0.06..=0.35).contains(&d) {
            let sc = d - 0.5 * (sl + sr);
            if sc > best {
                best = sc;
                bu = u0;
            }
        }
    }
    bu
}

#[pymodule]
fn roadmesh_rs(m: &Bound<'_, PyModule>) -> PyResult<()> {
    m.add_function(wrap_pyfunction!(mesh_level, m)?)?;
    m.add_function(wrap_pyfunction!(cell_quantiles, m)?)?;
    m.add_function(wrap_pyfunction!(held_mask, m)?)?;
    m.add_class::<PointGrid>()?;
    Ok(())
}
