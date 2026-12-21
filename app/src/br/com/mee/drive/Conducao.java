package br.com.mee.drive;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;

/** Segura o GPS e o processo vivos com o celular no bolso, até o usuário tocar em Encerrar. */
public class Conducao extends Service implements LocationListener {
    static volatile Location posicao;
    private PowerManager.WakeLock trava;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        if (i != null && "fim".equals(i.getAction())) {
            sendBroadcast(new Intent("br.com.mee.drive.FIM").setPackage(getPackageName()));
            stopSelf();
            return START_NOT_STICKY;
        }
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        nm.createNotificationChannel(new NotificationChannel("conducao", "Modo condução", NotificationManager.IMPORTANCE_LOW));
        PendingIntent abrir = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent fim = PendingIntent.getService(this, 1, new Intent(this, Conducao.class).setAction("fim"), PendingIntent.FLAG_IMMUTABLE);
        startForeground(1, new Notification.Builder(this, "conducao").setSmallIcon(android.R.drawable.ic_menu_directions)
                .setContentTitle("meeDrive ativo").setContentIntent(abrir)
                .addAction(new Notification.Action.Builder(null, "Encerrar", fim).build()).build());
        try {
            LocationManager lm = (LocationManager) getSystemService(LOCATION_SERVICE);
            lm.removeUpdates(this);
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0, this);
        } catch (SecurityException e) { /* sem permissão ainda */ }
          catch (IllegalArgumentException e) { /* aparelho sem GPS */ }
        if (trava == null) {
            trava = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "meedrive:conducao");
            trava.acquire(6 * 60 * 60 * 1000L);
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        ((LocationManager) getSystemService(LOCATION_SERVICE)).removeUpdates(this);
        if (trava != null && trava.isHeld()) trava.release();
        posicao = null;
    }

    static long idade(Location l) { return (SystemClock.elapsedRealtimeNanos() - l.getElapsedRealtimeNanos()) / 1000000000L; }

    @Override public void onLocationChanged(Location l) { posicao = l; }
    @Override public void onStatusChanged(String p, int s, Bundle b) { }
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }
}
