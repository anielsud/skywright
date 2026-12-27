package com.skywright.frame;

/** The real app (build.sh --real): the site's address and the release's built in, and none of the test's switches */
final class Cfg {
    static final boolean GAME = @GAME@; // the C++ runs the game and draws it under the page. false (till its loop is in): the page runs the game itself, as in the browser
    static final boolean PLAYERS = @PLAYERS@; // a player's app: its statistics are sent. false, unless the release says so (build.sh PLAYERS=1)
    static final String REPORT = ""; // where the recorder sends its rows (Rec.java); none: there is no recorder
    static String site(Main m) { return "https://anielsud.github.io/skywright/"; }
    static String updates(Main m) { return "https://github.com/anielsud/skywright/releases/download/android/"; }
    static long limit(Main m) { return 0; }
    static String hold(Main m) { return ""; }
    static void opened(Main m) { }
    static void closed(Main m) { }
}
