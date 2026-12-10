package com.crabbiq.downloader.engine

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import androidx.core.app.NotificationCompat
import com.crabbiq.downloader.MainActivity
import com.crabbiq.downloader.R
import com.crabbiq.downloader.ShareModalActivity
import com.crabbiq.downloader.data.CrabbiqDatabase
import com.crabbiq.downloader.security.UrlSecurity

class ClipboardMonitorService : Service() {

    companion object {
        const val CHANNEL_ID = "crabbiq_clipboard"
        const val MONITOR_NOTIF_ID = 2001
        const val DETECTED_NOTIF_ID = 2002
    }

    private lateinit var clipboardManager: ClipboardManager
    private lateinit var db: CrabbiqDatabase
    private val handler = Handler(Looper.getMainLooper())
    private var lastRawClip: String? = null
    private val seenUrls = LinkedHashSet<String>()

    private val clipListener = ClipboardManager.OnPrimaryClipChangedListener {
        checkClipboardNow()
    }

    private val pollRunnable = object : Runnable {
        override fun run() {
            if (Settings.canDrawOverlays(this@ClipboardMonitorService)) {
                checkClipboardNow()
            }
            handler.postDelayed(this, 1500L)
        }
    }

    private fun checkClipboardNow() {
        try {
            val s = db.getSettings()
            if (!s.clipboardMonitorEnabled || !s.backgroundNotifications) return

            val clip = clipboardManager.primaryClip ?: return
            if (clip.itemCount == 0) return
            val text = clip.getItemAt(0).coerceToText(this)?.toString()?.trim() ?: return
            if (text == lastRawClip) return
            lastRawClip = text

            val url = UrlSecurity.extractFirstUrl(text) ?: return
            if (seenUrls.contains(url)) return
            seenUrls.add(url)
            if (seenUrls.size > 100) {
                seenUrls.iterator().let { it.next(); it.remove() }
            }
            postDetectedNotification(url)
        } catch (_: Exception) {}
    }

    override fun onCreate() {
        super.onCreate()
        db = CrabbiqDatabase(this)
        createChannel()
        clipboardManager = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        // Seed initial clipboard so we don't notify for an old link already in clipboard
        try {
            lastRawClip = clipboardManager.primaryClip
                ?.takeIf { it.itemCount > 0 }
                ?.getItemAt(0)
                ?.coerceToText(this)
                ?.toString()
                ?.trim()
            UrlSecurity.extractFirstUrl(lastRawClip)?.let { seenUrls.add(it) }
        } catch (_: Exception) {}
        clipboardManager.addPrimaryClipChangedListener(clipListener)
        handler.postDelayed(pollRunnable, 1500L)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val openAppIntent = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        val notif = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.crabbiq_logo)
            .setContentTitle("CRABBIQ Clipboard Monitor")
            .setContentText("Watching for newly copied links")
            .setContentIntent(openAppIntent)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .build()
        startForeground(MONITOR_NOTIF_ID, notif)
        return START_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacks(pollRunnable)
        try {
            clipboardManager.removePrimaryClipChangedListener(clipListener)
        } catch (_: Exception) {}
        val nm = getSystemService(NotificationManager::class.java)
        nm.cancel(MONITOR_NOTIF_ID)
        nm.cancel(DETECTED_NOTIF_ID)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun postDetectedNotification(url: String) {
        val modalIntent = Intent(this, ShareModalActivity::class.java).apply {
            action = Intent.ACTION_SEND
            putExtra(Intent.EXTRA_TEXT, url)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        val pi = PendingIntent.getActivity(
            this,
            url.hashCode(),
            modalIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val nm = getSystemService(NotificationManager::class.java)
        val notif = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.crabbiq_logo)
            .setContentTitle("Download link detected")
            .setContentText(url)
            .setContentIntent(pi)
            .addAction(R.drawable.crabbiq_logo, "Download", pi)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        nm.notify(DETECTED_NOTIF_ID, notif)
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(
                CHANNEL_ID,
                "Clipboard Link Detection",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Notifies when a supported download link is copied"
            }
            getSystemService(NotificationManager::class.java).createNotificationChannel(ch)
        }
    }
}
