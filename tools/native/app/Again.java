package com.skywright.frame;

import android.app.Activity; import android.content.*; import android.os.*; import android.os.Process;

/** Starts the app again (Graphics.java): in a process of its own, for the app's has to end and can't start itself after that */
public class Again extends Activity {
    @Override public void onCreate(Bundle b) {
        super.onCreate(b); Process.killProcess(getIntent().getIntExtra("pid", 0));
        startActivity(new Intent(Intent.ACTION_MAIN).setClass(this, Main.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK)); finish(); Runtime.getRuntime().exit(0);
    }
}
