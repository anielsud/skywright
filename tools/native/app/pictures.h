// Pictures of vehicles for the Vehicles menu, in the app (pictures.cpp).
#pragma once
#include <stdint.h>
#include <string>
bool picturesBusy();                                    // one is wanted, or being made: the hangar has to be drawn
void picturesOpen();                                    // once, after gameOpen
void picturesEvent(uint32_t op, const uint8_t* p);      // what the core tells (skygfx.h SG_EV_*)
std::string picturesTake(double id);                    // any thread. "": not there yet; "none": it can't be had; else "W,H,w,h;", W by H pixels (four bytes, over nothing), w by h of its shadow (a byte)
