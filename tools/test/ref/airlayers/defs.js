// the layers here by name: { id, create(ctx), update(ctx, frame), dispose(ctx) } (as registerLayer takes them)
export const DEFS = new Map();
export const def = (d) => { DEFS.set(d.id, d); };
