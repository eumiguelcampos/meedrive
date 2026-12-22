package br.com.mee.drive;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;

/**
 * Atualização pelo GitHub: baixa em segundo plano (retoma de onde parou), confere tamanho, SHA-256 e
 * assinatura, e só então oferece instalar. O Android ainda pede a confirmação.
 */
public class Atualizador extends BroadcastReceiver {
    private static final String ULTIMA = "https://api.github.com/repos/eumiguelcampos/meedrive/releases/latest";
    private static volatile String fase = "";          // "", baixando, baixado, erro
    private static volatile long baixado, total;
    private static volatile boolean rodando;

    private static SharedPreferences dados(Context c) { return c.getSharedPreferences("atualizacao", Context.MODE_PRIVATE); }
    private static File arquivo(Context c) { return new File(c.getCacheDir(), "atualizacao.apk"); }

    /** devolve a versão nova (ex.: "v0.2.0") ou "" */
    static String procurar(Context c, String atual) throws Exception {
        HttpURLConnection h = abrir(ULTIMA);
        if (h.getResponseCode() != 200) throw new java.io.IOException("GitHub respondeu " + h.getResponseCode());
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        try (InputStream in = h.getInputStream()) {
            byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n);
        }
        JSONObject j = new JSONObject(o.toString("UTF-8"));
        String versao = j.getString("tag_name");
        if (!maior(versao, atual)) return "";
        JSONArray a = j.getJSONArray("assets");
        for (int i = 0; i < a.length(); i++) {
            JSONObject x = a.getJSONObject(i);
            String url = x.getString("browser_download_url");
            if (url.startsWith("https://github.com/eumiguelcampos/meedrive/") && url.endsWith(".apk")) {
                if (!rodando && !versao.equals(dados(c).getString("versao", ""))) {
                    arquivo(c).delete();
                    fase = "";
                }
                dados(c).edit().putString("versao", versao).putString("url", url)
                        .putLong("tamanho", x.optLong("size", 0)).putString("digest", x.optString("digest", "")).apply();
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

    /** o que a tela mostra. Se o app foi fechado no meio, o download continua de onde estava */
    static JSONObject estado(Context c) throws Exception {
        SharedPreferences d = dados(c);
        String versao = d.getString("versao", "");
        if (fase.isEmpty() && !versao.isEmpty()) {
            String atual = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
            if (!maior(versao, atual)) {                 // já instalada: limpa
                d.edit().clear().apply();
                arquivo(c).delete();
                versao = "";
            } else if (d.getBoolean("querendo", false)) baixar(c);
        }
        return new JSONObject().put("fase", fase).put("versao", versao).put("baixado", baixado).put("total", total);
    }

    static synchronized void baixar(Context contexto) {
        final Context c = contexto.getApplicationContext();
        final SharedPreferences d = dados(c);
        final String url = d.getString("url", "");
        if (rodando || url.isEmpty()) return;
        rodando = true;
        d.edit().putBoolean("querendo", true).apply();
        total = d.getLong("tamanho", 0);
        baixado = arquivo(c).length();
        fase = "baixando";
        new Thread() {
            public void run() {
                try {
                    File f = arquivo(c);
                    if (total <= 0 || f.length() != total) {
                        if (total > 0 && f.length() > total) f.delete();
                        HttpURLConnection h = abrir(url);
                        if (f.length() > 0) h.setRequestProperty("Range", "bytes=" + f.length() + "-");
                        int codigo = h.getResponseCode();
                        if (codigo != 200 && codigo != 206) { f.delete(); throw new java.io.IOException("download respondeu " + codigo); }
                        boolean continua = codigo == 206;
                        baixado = continua ? f.length() : 0;
                        if (total <= 0 && h.getContentLengthLong() > 0) total = baixado + h.getContentLengthLong();
                        try (InputStream in = h.getInputStream(); OutputStream out = new FileOutputStream(f, continua)) {
                            byte[] b = new byte[16384];
                            for (int n; (n = in.read(b)) > 0; ) {
                                out.write(b, 0, n);
                                baixado += n;
                            }
                        }
                        if (total > 0 && f.length() < total) throw new java.io.IOException("download incompleto");
                    }
                    baixado = f.length();
                    conferir(c, f, d.getString("digest", ""));
                    fase = "baixado";
                } catch (Exception e) {
                    Log.w("MEEDRIVE", "atualização: " + e);
                    d.edit().putBoolean("querendo", false).apply();   // o pedaço baixado fica para a próxima tentativa
                    fase = "erro";
                } finally {
                    rodando = false;
                }
            }
        }.start();
    }

    private static HttpURLConnection abrir(String url) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(10000);
        h.setReadTimeout(20000);
        h.setRequestProperty("User-Agent", "meeDrive");
        return h;
    }

    /** SHA-256 da Release, mesmo pacote e mesma assinatura do app instalado; senão apaga */
    @SuppressWarnings("deprecation")
    private static void conferir(Context c, File f, String digest) throws Exception {
        if (digest.startsWith("sha256:")) {
            MessageDigest m = MessageDigest.getInstance("SHA-256");
            try (InputStream in = new FileInputStream(f)) {
                byte[] b = new byte[16384];
                for (int n; (n = in.read(b)) > 0; ) m.update(b, 0, n);
            }
            StringBuilder s = new StringBuilder("sha256:");
            for (byte x : m.digest()) s.append(String.format("%02x", x & 0xff));
            if (!s.toString().equals(digest)) { f.delete(); throw new SecurityException("hash não confere"); }
        }
        PackageManager p = c.getPackageManager();
        PackageInfo novo = p.getPackageArchiveInfo(f.getPath(), PackageManager.GET_SIGNATURES);
        Signature[] meu = p.getPackageInfo(c.getPackageName(), PackageManager.GET_SIGNATURES).signatures;
        if (novo == null || !c.getPackageName().equals(novo.packageName) || novo.signatures == null || !Arrays.equals(meu, novo.signatures)) {
            f.delete();
            throw new SecurityException("assinatura não confere");
        }
        Log.i("MEEDRIVE", "atualização conferida: " + f.length() + " bytes");
    }

    static void instalar(Context c) {
        if (!"baixado".equals(fase)) return;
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
                        File f = arquivo(app);
                        try (InputStream in = new FileInputStream(f); OutputStream out = s.openWrite("meedrive", 0, f.length())) {
                            byte[] b = new byte[65536];
                            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
                            s.fsync(out);
                        }
                        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                        s.commit(PendingIntent.getBroadcast(app, id, new Intent(app, Atualizador.class), flags).getIntentSender());
                    }
                } catch (Exception e) {
                    Log.w("MEEDRIVE", "instalar", e);
                    fase = "erro";
                }
            }
        }.start();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onReceive(Context c, Intent i) {
        int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -1);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirmar = i.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirmar != null) c.startActivity(confirmar.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else if (status != PackageInstaller.STATUS_SUCCESS && status != PackageInstaller.STATUS_FAILURE_ABORTED) {
            Log.w("MEEDRIVE", "instalação falhou: " + status);
            fase = "erro";
        }
    }
}
