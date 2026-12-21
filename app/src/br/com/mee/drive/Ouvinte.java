package br.com.mee.drive;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.Intent;
import android.os.Bundle;
import android.provider.Telephony;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;

/** Lê só os apps que o meeDrive conhece: mensagens, atividade física e chamada. Nada é gravado nem enviado. */
public class Ouvinte extends NotificationListenerService {
    static Ouvinte ativo;
    private static final Map<String, StatusBarNotification> mensagens = new LinkedHashMap<>();
    private static final Map<String, StatusBarNotification> atividades = new LinkedHashMap<>();
    private static StatusBarNotification chamada;

    @Override
    public void onListenerConnected() {
        ativo = this;
        try {
            for (StatusBarNotification n : getActiveNotifications()) guardar(n, false);
        } catch (Exception e) { /* ainda sem acesso */ }
    }

    @Override public void onListenerDisconnected() { ativo = null; }
    @Override public void onNotificationPosted(StatusBarNotification n) { guardar(n, true); }

    @Override
    public void onNotificationRemoved(StatusBarNotification n) {
        synchronized (mensagens) {
            mensagens.remove(n.getKey());
            atividades.remove(n.getKey());
            if (chamada != null && chamada.getKey().equals(n.getKey())) chamada = null;
        }
    }

    private String app(String pacote) {
        if (pacote.startsWith("com.whatsapp")) return "WhatsApp";
        if (pacote.startsWith("org.telegram")) return "Telegram";
        if (pacote.equals(Telephony.Sms.getDefaultSmsPackage(this))) return "SMS";
        if (pacote.equals("com.strava")) return "Strava";
        if (pacote.equals("com.sec.android.app.shealth")) return "Samsung Health";
        return null;
    }

    private void guardar(StatusBarNotification s, boolean nova) {
        Notification n = s.getNotification();
        synchronized (mensagens) {
            if (Notification.CATEGORY_CALL.equals(n.category)) { chamada = s; return; }
            String a = app(s.getPackageName());
            if (a == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            if (a.equals("Strava") || a.equals("Samsung Health")) { atividades.put(s.getKey(), s); return; }
            if (s.isOngoing() || texto(n, Notification.EXTRA_TEXT).isEmpty()) return;
            mensagens.remove(s.getKey());
            mensagens.put(s.getKey(), s);
        }
    }

    private static String texto(Notification n, String chave) {
        CharSequence c = n.extras.getCharSequence(chave);
        return c == null ? "" : c.toString();
    }

    /** mensagens, atividade e chamada no momento */
    static JSONObject estado() throws JSONException {
        JSONObject j = new JSONObject();
        Ouvinte o = ativo;
        if (o == null) return j;
        synchronized (mensagens) {
            JSONArray lista = new JSONArray();
            for (StatusBarNotification s : mensagens.values()) {
                Notification n = s.getNotification();
                lista.put(new JSONObject().put("id", s.getKey()).put("quando", s.getPostTime()).put("app", o.app(s.getPackageName()))
                        .put("de", texto(n, Notification.EXTRA_TITLE)).put("texto", texto(n, Notification.EXTRA_TEXT))
                        .put("responde", resposta(n) != null));
            }
            j.put("mensagens", lista);
            JSONArray at = new JSONArray();
            for (StatusBarNotification s : atividades.values()) {
                Notification n = s.getNotification();
                at.put(new JSONObject().put("app", o.app(s.getPackageName())).put("titulo", texto(n, Notification.EXTRA_TITLE))
                        .put("texto", texto(n, Notification.EXTRA_TEXT)));
            }
            j.put("atividades", at);
            if (chamada != null) j.put("chamada", texto(chamada.getNotification(), Notification.EXTRA_TITLE));
        }
        return j;
    }

    private static Notification.Action resposta(Notification n) {
        if (n.actions != null) for (Notification.Action a : n.actions) if (a.getRemoteInputs() != null) return a;
        return null;
    }

    static boolean responder(String chave, String texto) {
        Ouvinte o = ativo;
        StatusBarNotification s;
        synchronized (mensagens) { s = mensagens.get(chave); }
        if (o == null || s == null) return false;
        Notification.Action a = resposta(s.getNotification());
        if (a == null) return false;
        try {
            Bundle b = new Bundle();
            for (RemoteInput r : a.getRemoteInputs()) b.putCharSequence(r.getResultKey(), texto);
            Intent i = new Intent();
            RemoteInput.addResultsToIntent(a.getRemoteInputs(), i, b);
            a.actionIntent.send(o, 0, i);
            return true;
        } catch (PendingIntent.CanceledException e) {
            return false;
        }
    }
}
