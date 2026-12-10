package com.ybex.app;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebSettings;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

// v418: registers Ybex's own native plugin (MetaEventsPlugin: Meta app events + Google Play install referrer).
// Copied over the generated MainActivity by android-app/scripts/mac-prepare-android.sh.
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MetaEventsPlugin.class);
        registerPlugin(MetaEventsPlugin.YbexBarsPlugin.class); // v430: status bar in the app's colour (Android 15+ too)
        super.onCreate(savedInstanceState);
        // v476 (Android QA A14): phone "Large / Huge font" (130–160%) cut the bottom nav labels ("Camp…") and broke
        // headings. Text still grows with the phone setting, but at most 115%.
        try {
            WebSettings ws = getBridge().getWebView().getSettings();
            int zoom = Math.round(getResources().getConfiguration().fontScale * 100);
            ws.setTextZoom(Math.max(100, Math.min(zoom, 115)));
        } catch (Exception ignored) { }
        // v513 (v504 report #54): Android 15+ draws the app edge-to-edge, so the page went under the ◁ ○ □ / gesture bar
        // and the bottom nav, Continue and Quick action buttons sat behind it. The web view now ends above that bar;
        // the strip under it is painted by YbexBars (the screen's bottom colour).
        if (Build.VERSION.SDK_INT >= 35) {
            try {
                final View wv = getBridge().getWebView();
                ViewCompat.setOnApplyWindowInsetsListener(wv, (v, insets) -> {
                    Insets nb = insets.getInsets(WindowInsetsCompat.Type.navigationBars());
                    ViewGroup.LayoutParams raw = v.getLayoutParams();
                    if (raw instanceof ViewGroup.MarginLayoutParams) {
                        ViewGroup.MarginLayoutParams lp = (ViewGroup.MarginLayoutParams) raw;
                        if (lp.bottomMargin != nb.bottom) { lp.bottomMargin = nb.bottom; v.setLayoutParams(lp); }
                    }
                    return new WindowInsetsCompat.Builder(insets)
                        .setInsets(WindowInsetsCompat.Type.navigationBars(), Insets.of(nb.left, nb.top, nb.right, 0))
                        .build();
                });
                ViewCompat.requestApplyInsets(wv);
            } catch (Exception ignored) { }
        }
    }
}
