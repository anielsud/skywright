"""alti.py : the ground's height at local x, z: swissALTI3D's 2 m tiles"""
import os,sys,numpy as np
sys.path.insert(0,__import__('os').path.expanduser('~') + '/Development/sw-loop/tools/realworld')
from common import latlon,wgs_to_lv95
import swissheights as SH
S=SH.Swiss(os.path.expanduser('~/.cache/skywright-real/lauterbrunnen/swissalti3d'))
def at(x,z): E,N=wgs_to_lv95(*latlon(np.c_[np.ravel(x),np.ravel(z)])); return S.sample(E,N)
