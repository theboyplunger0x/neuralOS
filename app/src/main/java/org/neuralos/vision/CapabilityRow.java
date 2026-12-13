package org.neuralos.vision;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.Switch;
import android.widget.TextView;

/** One visual language for on-device capabilities. */
final class CapabilityRow extends LinearLayout {
    final TextView status, action;
    final LinearLayout words;
    final Switch toggle;
    final ProgressBar progress;
    CapabilityRow(Context context, int glyph, String name) {
        super(context);
        setOrientation(VERTICAL);
        setPadding(dp(12), dp(14), dp(16), dp(14));
        GradientDrawable surface = new GradientDrawable();
        surface.setColor(0xFF191B1F); surface.setCornerRadius(dp(14)); surface.setStroke(dp(1), 0xFF303236);
        setBackground(surface);
        LinearLayout row = new LinearLayout(context); row.setGravity(Gravity.CENTER_VERTICAL);
        row.addView(new Glyph(context, glyph), new LayoutParams(dp(44), dp(44)));
        words = new LinearLayout(context); words.setOrientation(VERTICAL); words.setPadding(dp(12), 0, dp(6), 0);
        TextView title = label(name, 18, Color.WHITE); words.addView(title);
        status = label("", 12, 0xFF85878B); words.addView(status);
        row.addView(words, new LayoutParams(0, -2, 1));
        action = label("View", 13, Color.WHITE); action.setGravity(Gravity.CENTER);
        row.addView(action, new LayoutParams(dp(48), dp(48)));
        toggle = new Switch(context); toggle.setShowText(false);
        toggle.setThumbTintList(ColorStateList.valueOf(Color.WHITE));
        toggle.setTrackTintList(new ColorStateList(new int[][]{new int[]{android.R.attr.state_checked}, new int[]{}}, new int[]{0xFF888B90, 0xFF3B3E43}));
        row.addView(toggle, new LayoutParams(dp(56), dp(48)));
        addView(row, new LayoutParams(-1,-2));
        progress = new ProgressBar(context,null,android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);progress.setProgressTintList(ColorStateList.valueOf(Color.WHITE));
        progress.setProgressBackgroundTintList(ColorStateList.valueOf(0xFF303236));progress.setVisibility(View.GONE);
        LayoutParams track = new LayoutParams(-1,dp(3));track.topMargin=dp(12);addView(progress,track);
        LayoutParams size = new LayoutParams(-1,-2);size.bottomMargin=dp(12);setLayoutParams(size);
    }
    private TextView label(String value,int size,int color) {
        TextView label=new TextView(getContext());label.setText(value);label.setTextSize(size);label.setTextColor(color);return label;
    }
    private int dp(int value) {return Math.round(value*getResources().getDisplayMetrics().density);}
}
