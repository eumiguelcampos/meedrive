package br.com.mee.drive;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Procura a Release mais nova no GitHub e entrega o APK ao instalador do Android, que pede a confirmação. */
public class Atualizador extends BroadcastReceiver {
    private static final String ULTIMA = "https://api.github.com/repos/eumiguelcampos/meedrive/releases/latest";
    private static String apk;

    /** devolve a versão nova (ex.: "v0.2.0") ou "" */
    static String procurar(String atual) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(ULTIMA).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(8000);
        c.setRequestProperty("User-Agent", "meeDrive");
        if (c.getResponseCode() != 200) throw new java.io.IOException("GitHub respondeu " + c.getResponseCode());
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        try (InputStream in = c.getInputStream()) {
            byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n);
        }
        JSONObject j = new JSONObject(o.toString("UTF-8"));
        String versao = j.getString("tag_name");
        if (!maior(versao, atual)) return "";
        JSONArray a = j.getJSONArray("assets");
        for (int i = 0; i < a.length(); i++) {
            String url = a.getJSONObject(i).getString("browser_download_url");
            if (url.startsWith("https://github.com/eumiguelcampos/meedrive/") && url.endsWith(".apk")) {
                apk = url;
                return versao;
            }
        }
        return "";
    }

    static boolean maior(String nova, String atual) {
        String[] a = nova.replace("v", "").split("\\."), b = atual.replace("v", "").split("\\.");
        for (int i = 0; i < Math.max(a.length, b.length); i++) {
            int x = i < a.length ? Integer.parseInt(a[i]) : 0, y = i < b.length ? Integer.parseInt(b[i]) : 0;
            if (x != y) return x > y;
        }
        return false;
    }

    /** baixa e instala; o Android só aceita se a assinatura for a mesma */
    static void instalar(Context c) {
        if (apk == null) return;
        if (!c.getPackageManager().canRequestPackageInstalls()) {
            c.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + c.getPackageName()))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return;
        }
        final Context app = c.getApplicationContext();
        new Thread() {
            public void run() {
                try {
                    PackageInstaller p = app.getPackageManager().getPackageInstaller();
                    int id = p.createSession(new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL));
                    try (PackageInstaller.Session s = p.openSession(id)) {
                        HttpURLConnection h = (HttpURLConnection) new URL(apk).openConnection();
                        h.setRequestProperty("User-Agent", "meeDrive");
                        try (InputStream in = h.getInputStream(); OutputStream out = s.openWrite("meedrive", 0, -1)) {
                            byte[] b = new byte[65536];
                            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
                            s.fsync(out);
                        }
                        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                        s.commit(PendingIntent.getBroadcast(app, id, new Intent(app, Atualizador.class), flags).getIntentSender());
                    }
                } catch (Exception e) {
                    Log.w("MEEDRIVE", "atualização", e);
                }
            }
        }.start();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onReceive(Context c, Intent i) {
        if (i.getIntExtra(PackageInstaller.EXTRA_STATUS, -1) == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirmar = i.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirmar != null) c.startActivity(confirmar.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
    }
}
