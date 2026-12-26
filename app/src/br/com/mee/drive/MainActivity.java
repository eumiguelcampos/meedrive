package br.com.mee.drive;

import android.view.View;
import android.Manifest;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.location.Location;
import android.media.AudioAttributes;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import android.telecom.TelecomManager;
import android.util.Base64;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class MainActivity extends Activity {
    private WebView web;
    private TextToSpeech voz;
    private volatile boolean abaixar = true;
    private volatile float volume = 1f;
    private volatile boolean vivaVoz, calarEmChamada = true;
    private final java.util.ArrayDeque<String> naFila = new java.util.ArrayDeque<>();
    private android.media.MediaPlayer tocadorVoz;
    private android.media.AudioFocusRequest foco;
    private final java.util.concurrent.atomic.AtomicInteger falas = new java.util.concurrent.atomic.AtomicInteger();
    private String capaDe = "", capa = "";

    private final BroadcastReceiver fim = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { finishAndRemoveTask(); }
    };

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(0xff0d0e10);
        getWindow().setNavigationBarColor(0xff0d0e10);
        web = new WebView(this);
        web.setBackgroundColor(0xff0d0e10);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " meeDrive");   // os servidores de mapa pedem que o app se identifique
        web.addJavascriptInterface(new Mee(), "Mee");
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) {
                Log.i("MEEDRIVE", m.message() + " (" + m.lineNumber() + ")");
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
        voz = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
            @Override public void onInit(int estado) {
                if (estado != TextToSpeech.SUCCESS) return;
                voz.setLanguage(new Locale("pt", "BR"));
                // como voz de navegação, a música abaixa sozinha e volta quando a fala termina
                android.media.AudioAttributes a = new android.media.AudioAttributes.Builder()
                        .setUsage(android.media.AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                        .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH).build();
                voz.setAudioAttributes(a);
                foco = new android.media.AudioFocusRequest.Builder(android.media.AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(a).build();
                voz.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() {
                    @Override public void onStart(String id) { }
                    @Override public void onDone(final String id) {
                        if (!id.startsWith("arq:")) { soltarAudio(); return; }
                        runOnUiThread(new Runnable() { @Override public void run() { naFila.add(id.substring(4)); tocarFala(); } });
                    }
                    @Override public void onError(String id) { soltarAudio(); }
                });
            }
        });
        IntentFilter f = new IntentFilter("br.com.mee.drive.FIM");
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(fim, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(fim, f);
        List<String> pedir = new ArrayList<>();
        pedir.add(Manifest.permission.ACCESS_FINE_LOCATION);
        pedir.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        pedir.add(Manifest.permission.READ_PHONE_STATE);
        pedir.add(Manifest.permission.ANSWER_PHONE_CALLS);
        if (Build.VERSION.SDK_INT >= 33) pedir.add(Manifest.permission.POST_NOTIFICATIONS);
        requestPermissions(pedir.toArray(new String[0]), 1);
        ligar();
    }

    private boolean temLocal() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void ligar() {
        if (temLocal()) startForegroundService(new Intent(this, Conducao.class));
    }

    @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) { ligar(); }

    /** voltou para a frente: o reconhecimento já acabou, a tela não pode continuar em "Ouvindo" */
    @Override
    protected void onResume() {
        super.onResume();
        ligar();   // a localização pode ter sido liberada ou ligada lá nos ajustes do Android
        if (web != null) web.evaluateJavascript("window.fimDaVoz && fimDaVoz()", null);
    }

    @Override public void onBackPressed() { web.evaluateJavascript("window.voltar && voltar()", null); }

    @Override
    protected void onDestroy() {
        unregisterReceiver(fim);
        if (voz != null) voz.shutdown();
        stopService(new Intent(this, Conducao.class));
        web.destroy();
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent dados) {
        ArrayList<String> ditado = resultado == RESULT_OK && dados != null ? dados.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        // cancelado ou sem fala: avisa a tela mesmo assim, para ela não ficar em "Ouvindo"
        String texto = ditado == null || ditado.isEmpty() ? "" : ditado.get(0);
        web.evaluateJavascript("window.ditado(" + pedido + "," + JSONObject.quote(texto) + ")", null);
    }

    private MediaController tocando() {
        try {
            MediaSessionManager m = (MediaSessionManager) getSystemService(MEDIA_SESSION_SERVICE);
            List<MediaController> l = m.getActiveSessions(new ComponentName(this, Ouvinte.class));
            for (MediaController c : l)
                if (c.getPlaybackState() != null && c.getPlaybackState().getState() == PlaybackState.STATE_PLAYING) return c;
            return l.isEmpty() ? null : l.get(0);
        } catch (SecurityException e) {
            return null;
        }
    }

    private String capaDe(MediaMetadata m, String chave) {
        if (chave.equals(capaDe) && !capa.isEmpty()) return capa;
        capaDe = chave;
        capa = "";
        Bitmap b = m.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART);
        if (b == null) b = m.getBitmap(MediaMetadata.METADATA_KEY_ART);
        if (b == null) return capa;
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        Bitmap.createScaledBitmap(b, 300, 300, true).compress(Bitmap.CompressFormat.JPEG, 80, o);
        capa = "data:image/jpeg;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
        return capa;
    }

    class Mee {
        /** tudo o que a tela precisa, uma vez por segundo */
        @JavascriptInterface
        public String estado() {
            try {
                JSONObject j = Ouvinte.estado();
                String lista = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
                j.put("acesso", lista != null && lista.contains(getPackageName() + "/"));
                if (!temLocal()) j.put("local", "Permita a localização");
                else if (!((android.location.LocationManager) getSystemService(LOCATION_SERVICE)).isProviderEnabled("gps")
                        && !((android.location.LocationManager) getSystemService(LOCATION_SERVICE)).isProviderEnabled("network"))
                    j.put("local", "Ligue a localização do celular");
                Location l = Conducao.posicao;
                if (l != null) {
                    JSONObject g = new JSONObject().put("lat", l.getLatitude()).put("lon", l.getLongitude())
                            .put("vel", l.hasSpeed() ? l.getSpeed() * 3.6 : 0).put("acc", l.getAccuracy()).put("idade", Conducao.idade(l));
                    if (l.hasBearing()) g.put("rumo", l.getBearing());
                    j.put("gps", g);
                }
                MediaController c = tocando();
                MediaMetadata m = c == null ? null : c.getMetadata();
                if (m != null) {
                    String titulo = m.getString(MediaMetadata.METADATA_KEY_TITLE), artista = m.getString(MediaMetadata.METADATA_KEY_ARTIST);
                    PlaybackState p = c.getPlaybackState();
                    String fonte = c.getPackageName();
                    try {
                        fonte = getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(fonte, 0)).toString();
                    } catch (PackageManager.NameNotFoundException e) { /* fica o pacote */ }
                    j.put("musica", new JSONObject().put("titulo", titulo == null ? "" : titulo).put("artista", artista == null ? "" : artista)
                            .put("fonte", fonte).put("tocando", p != null && p.getState() == PlaybackState.STATE_PLAYING)
                            .put("capa", capaDe(m, titulo + "|" + artista)));
                }
                j.put("atualizacao", Atualizador.estado(MainActivity.this));
                return j.toString();
            } catch (Exception e) {
                Log.w("MEEDRIVE", e);
                return "{}";
            }
        }

        /** pedidos aos servidores de locais e endereços, sem o CORS do WebView */
        @JavascriptInterface
        public void http(final int id, final String url, final String corpo) {
            new Thread() {
                public void run() {
                    int status = 0;
                    String texto = "";
                    try {
                        java.net.URL u = new java.net.URL(url);
                        if (!url.startsWith("https://") || !java.util.Arrays.asList("overpass.openstreetmap.fr", "overpass-api.de",
                                "overpass.private.coffee", "nominatim.openstreetmap.org", "viacep.com.br", "revendedoresapi.anp.gov.br").contains(u.getHost()))
                            throw new SecurityException("servidor não previsto: " + u.getHost());
                        java.net.HttpURLConnection c = (java.net.HttpURLConnection) u.openConnection();
                        c.setConnectTimeout(8000);
                        c.setReadTimeout(20000);
                        c.setRequestProperty("User-Agent", "meeDrive/" + versao() + " (+https://github.com/eumiguelcampos/meedrive)");
                        if (!corpo.isEmpty()) {
                            c.setDoOutput(true);
                            c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                            c.getOutputStream().write(corpo.getBytes("UTF-8"));
                        }
                        status = c.getResponseCode();
                        java.io.InputStream e = status < 400 ? c.getInputStream() : c.getErrorStream();
                        if (e != null) {
                            ByteArrayOutputStream o = new ByteArrayOutputStream();
                            byte[] b = new byte[8192];
                            for (int n; (n = e.read(b)) > 0; ) o.write(b, 0, n);
                            texto = o.toString("UTF-8");
                        }
                    } catch (Exception e) { Log.w("MEEDRIVE", "http " + url + ": " + e); status = 0; }
                    Log.i("MEEDRIVE", "http " + status + " " + url);
                    final String js = "window.httpFim(" + id + "," + status + "," + JSONObject.quote(texto) + ")";
                    runOnUiThread(new Runnable() {
                        public void run() { web.evaluateJavascript(js, null); }
                    });
                }
            }.start();
        }

        /** apito curto de excesso de velocidade */
        @JavascriptInterface
        public void bipe() {
            if (calarEmChamada && emChamada()) return;
            final android.media.ToneGenerator t = new android.media.ToneGenerator(android.media.AudioManager.STREAM_MUSIC, 90);
            t.startTone(android.media.ToneGenerator.TONE_PROP_BEEP2, 400);
            web.postDelayed(new Runnable() { public void run() { t.release(); } }, 900);
        }

        @JavascriptInterface
        public void midia(String acao) {
            MediaController c = tocando();
            if (c == null) return;
            MediaController.TransportControls t = c.getTransportControls();
            if (acao.equals("ant")) t.skipToPrevious();
            else if (acao.equals("prox")) t.skipToNext();
            else if (c.getPlaybackState() != null && c.getPlaybackState().getState() == PlaybackState.STATE_PLAYING) t.pause();
            else t.play();
        }

        @JavascriptInterface
        public void falar(String texto) {
            if (voz == null || (calarEmChamada && emChamada())) return;
            if (abaixar && foco != null) ((android.media.AudioManager) getSystemService(AUDIO_SERVICE)).requestAudioFocus(foco);
            falas.incrementAndGet();
            android.os.Bundle p = new android.os.Bundle();
            p.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume);
            int r;
            if (vivaVoz) {       // grava a fala num arquivo para tocar no alto-falante do celular, mesmo com Bluetooth
                java.io.File f = new java.io.File(getCacheDir(), "fala" + System.nanoTime() + ".wav");
                r = voz.synthesizeToFile(texto, p, f, "arq:" + f.getPath());
            } else r = voz.speak(texto, TextToSpeech.QUEUE_ADD, p, "mee");
            if (r != TextToSpeech.SUCCESS) soltarAudio();
        }

        @JavascriptInterface
        public void abaixarMusica(boolean sim) { abaixar = sim; }

        @JavascriptInterface
        public void tema(final boolean claro) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    int cor = claro ? 0xfff1f2f5 : 0xff0d0e10;
                    getWindow().setStatusBarColor(cor);
                    getWindow().setNavigationBarColor(cor);
                    web.setBackgroundColor(cor);
                    int icones = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    View d = getWindow().getDecorView();
                    d.setSystemUiVisibility(claro ? d.getSystemUiVisibility() | icones : d.getSystemUiVisibility() & ~icones);
                }
            });
        }

        @JavascriptInterface
        public void ajustarVoz(double v, boolean viva, boolean cala) { volume = (float) v; vivaVoz = viva; calarEmChamada = cala; }

        @JavascriptInterface
        public void fechar() {
            runOnUiThread(new Runnable() { @Override public void run() { finishAndRemoveTask(); } });
        }

        @JavascriptInterface
        public void copiar(final String texto) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    ((android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(android.content.ClipData.newPlainText("meeDrive", texto));
                }
            });
        }

        @JavascriptInterface
        public void cancelarDitado(int pedido) { finishActivity(pedido); }

        @JavascriptInterface
        public boolean ditar(final int pedido) {
            try {
                startActivityForResult(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR"), pedido);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean responder(String chave, String texto) { return Ouvinte.responder(chave, texto); }

        @SuppressWarnings("deprecation")
        @JavascriptInterface
        public void chamada(boolean atender) {
            try {
                TelecomManager t = (TelecomManager) getSystemService(TELECOM_SERVICE);
                if (atender) t.acceptRingingCall();
                else if (Build.VERSION.SDK_INT >= 28) t.endCall();
            } catch (SecurityException e) { Log.w("MEEDRIVE", e); }
        }

        /** toca? (telefone tocando agora) */
        @JavascriptInterface
        public boolean tocandoChamada() {
            try {
                return ((android.telephony.TelephonyManager) getSystemService(TELEPHONY_SERVICE)).getCallState()
                        == android.telephony.TelephonyManager.CALL_STATE_RINGING;
            } catch (SecurityException e) {
                return false;
            }
        }

        @JavascriptInterface
        public String versao() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (PackageManager.NameNotFoundException e) {
                return "0";
            }
        }

        @JavascriptInterface
        public void procurarAtualizacao(final boolean manual) {
            final String atual = versao();
            new Thread() {
                public void run() {
                    String v = "";
                    try {
                        v = Atualizador.procurar(MainActivity.this, atual);
                    } catch (Exception e) { Log.w("MEEDRIVE", "procurar atualização: " + e); v = "erro"; }
                    final String nova = v;
                    runOnUiThread(new Runnable() {
                        public void run() { web.evaluateJavascript("window.novaVersao(" + JSONObject.quote(nova) + "," + manual + ")", null); }
                    });
                }
            }.start();
        }

        @JavascriptInterface
        public void atualizar() { Atualizador.baixar(MainActivity.this); }

        @JavascriptInterface
        public void instalar() { Atualizador.instalar(MainActivity.this); }

        @JavascriptInterface
        public void sair() { moveTaskToBack(true); }

        /** abre o assistente padrão do telefone (Gemini, Bixby…), o mesmo do atalho do sistema */
        @JavascriptInterface
        public boolean assistente() {
            try {
                if (showAssist(null)) return true;
            } catch (Exception e) { Log.w("MEEDRIVE", "assistente: " + e); }
            // sem assistente pelo sistema: tenta os pedidos antigos
            for (String acao : new String[] { Intent.ACTION_ASSIST, Intent.ACTION_VOICE_COMMAND }) {
                try {
                    startActivity(new Intent(acao).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    return true;
                } catch (Exception e) { Log.w("MEEDRIVE", "assistente: " + e); }
            }
            return false;
        }

        /** abre o app da Tuya (ou Smart Life), onde a bateria do patinete aparece */
        @JavascriptInterface
        public boolean tuya() {
            for (String pacote : new String[] { "com.tuya.smart", "com.tuya.smartlife" }) {
                Intent i = getPackageManager().getLaunchIntentForPackage(pacote);
                if (i != null) {
                    startActivity(i);
                    return true;
                }
            }
            return false;
        }

        /** abre o discador do próprio telefone */
        @JavascriptInterface
        public void telefone() {
            try {
                startActivity(new Intent(Intent.ACTION_DIAL));
            } catch (Exception e) { Log.w("MEEDRIVE", e); }
        }

        @JavascriptInterface
        public void permitirNotificacoes() {
            startActivity(new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"));
        }
    }

    /** devolve o volume da música só depois da última fala da fila */
    private void soltarAudio() {
        if (falas.decrementAndGet() > 0) return;
        falas.set(0);
        if (foco != null) ((android.media.AudioManager) getSystemService(AUDIO_SERVICE)).abandonAudioFocusRequest(foco);
    }

    /** ligação comum ou de aplicativo (WhatsApp etc.) */
    private boolean emChamada() {
        int m = ((android.media.AudioManager) getSystemService(AUDIO_SERVICE)).getMode();
        return m == android.media.AudioManager.MODE_IN_CALL || m == android.media.AudioManager.MODE_IN_COMMUNICATION;
    }

    /** toca uma fala de cada vez no alto-falante do aparelho */
    private void tocarFala() {
        if (tocadorVoz != null || naFila.isEmpty()) return;
        final java.io.File f = new java.io.File(naFila.poll());
        tocadorVoz = new android.media.MediaPlayer();
        final Runnable fim = new Runnable() {
            @Override public void run() {
                if (tocadorVoz != null) { tocadorVoz.release(); tocadorVoz = null; }
                f.delete();
                soltarAudio();
                tocarFala();
            }
        };
        try {
            tocadorVoz.setAudioAttributes(new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH).build());
            tocadorVoz.setDataSource(f.getPath());
            tocadorVoz.prepare();
            for (android.media.AudioDeviceInfo d : ((android.media.AudioManager) getSystemService(AUDIO_SERVICE)).getDevices(android.media.AudioManager.GET_DEVICES_OUTPUTS))
                if (d.getType() == android.media.AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) { tocadorVoz.setPreferredDevice(d); break; }
            tocadorVoz.setOnCompletionListener(new android.media.MediaPlayer.OnCompletionListener() {
                @Override public void onCompletion(android.media.MediaPlayer m) { fim.run(); }
            });
            tocadorVoz.start();
        } catch (Exception e) { fim.run(); }
    }
}
