package com.crabbiq.downloader.engine

import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.MediaScannerConnection
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.crabbiq.downloader.CrabbiqApp
import com.crabbiq.downloader.MainActivity
import com.crabbiq.downloader.R
import com.crabbiq.downloader.data.CrabbiqDatabase
import com.crabbiq.downloader.data.DownloadRecord
import com.crabbiq.downloader.security.UrlSecurity
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLRequest
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class DownloadForegroundService : Service() {

    companion object {
        const val ACTION_ENQUEUE = "com.crabbiq.downloader.ACTION_ENQUEUE"
        const val ACTION_PAUSE = "com.crabbiq.downloader.ACTION_PAUSE"
        const val ACTION_RESUME = "com.crabbiq.downloader.ACTION_RESUME"
        const val ACTION_CANCEL = "com.crabbiq.downloader.ACTION_CANCEL"
        const val ACTION_BROADCAST_UPDATE = "com.crabbiq.downloader.DOWNLOAD_UPDATED"

        const val EXTRA_ID = "id"
        const val EXTRA_URL = "url"
        const val EXTRA_TITLE = "title"
        const val EXTRA_SOURCE = "source"
        const val EXTRA_THUMBNAIL = "thumbnail"
        const val EXTRA_FORMAT = "format"
        const val EXTRA_QUALITY = "quality"
        const val EXTRA_FORMAT_ID = "formatId"
        const val EXTRA_IS_AUDIO = "isAudioOnly"
        const val EXTRA_IS_DIRECT = "isDirect"
        const val EXTRA_SIZE = "sizeBytes"
        const val EXTRA_CONVERT_AUDIO = "convertAudio"

        private const val FOREGROUND_NOTIF_ID = 1001

        fun enqueue(
            context: Context,
            info: MediaInfo,
            option: FormatOption
        ) {
            val intent = Intent(context, DownloadForegroundService::class.java).apply {
                action = ACTION_ENQUEUE
                putExtra(EXTRA_URL, info.url)
                putExtra(EXTRA_TITLE, info.title)
                putExtra(EXTRA_SOURCE, info.source)
                putExtra(EXTRA_THUMBNAIL, info.thumbnail)
                putExtra(EXTRA_FORMAT, option.rawExt)
                putExtra(EXTRA_QUALITY, option.label)
                putExtra(EXTRA_FORMAT_ID, option.formatId)
                putExtra(EXTRA_IS_AUDIO, option.isAudioOnly)
                putExtra(EXTRA_IS_DIRECT, option.isDirect)
                putExtra(EXTRA_SIZE, option.sizeBytes ?: -1L)
                putExtra(EXTRA_CONVERT_AUDIO, option.convertToAudio)
            }
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }
    }

    private lateinit var db: CrabbiqDatabase
    private val executor = Executors.newFixedThreadPool(3)
    private val cancelledIds = ConcurrentHashMap.newKeySet<String>()
    private val pausedIds = ConcurrentHashMap.newKeySet<String>()
    private val activeCount = ConcurrentHashMap.newKeySet<String>()

    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    override fun onCreate() {
        super.onCreate()
        db = CrabbiqDatabase(this)
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForegroundWithText("Preparing download...")

        when (intent?.action) {
            ACTION_ENQUEUE -> handleEnqueue(intent)
            ACTION_PAUSE -> {
                val id = intent.getStringExtra(EXTRA_ID) ?: return START_NOT_STICKY
                pausedIds.add(id)
                YoutubeDL.getInstance().destroyProcessById(id)
            }
            ACTION_CANCEL -> {
                val id = intent.getStringExtra(EXTRA_ID) ?: return START_NOT_STICKY
                cancelledIds.add(id)
                YoutubeDL.getInstance().destroyProcessById(id)
            }
            ACTION_RESUME -> {
                val id = intent.getStringExtra(EXTRA_ID) ?: return START_NOT_STICKY
                pausedIds.remove(id)
                cancelledIds.remove(id)
                db.getDownloadById(id)?.let { rec ->
                    val updated = rec.copy(status = "queued", error = null, updatedAt = System.currentTimeMillis())
                    db.upsertDownload(updated)
                    broadcastUpdate()
                    startRecord(updated)
                }
            }
        }
        return START_NOT_STICKY
    }

    private fun handleEnqueue(intent: Intent) {
        val url = intent.getStringExtra(EXTRA_URL) ?: return
        val title = intent.getStringExtra(EXTRA_TITLE) ?: "download"
        val source = intent.getStringExtra(EXTRA_SOURCE)
        val thumb = intent.getStringExtra(EXTRA_THUMBNAIL)
        val rawExt = (intent.getStringExtra(EXTRA_FORMAT) ?: "mp4").lowercase()
        val quality = intent.getStringExtra(EXTRA_QUALITY)
        val formatId = intent.getStringExtra(EXTRA_FORMAT_ID) ?: "best"
        val isAudio = intent.getBooleanExtra(EXTRA_IS_AUDIO, false)
        val isDirect = intent.getBooleanExtra(EXTRA_IS_DIRECT, false)
        val sizeVal = intent.getLongExtra(EXTRA_SIZE, -1L).takeIf { it > 0 }
        val convertAudio = intent.getStringExtra(EXTRA_CONVERT_AUDIO)

        val settings = db.getSettings()
        val saveDir = File(settings.downloadDir).apply { mkdirs() }
        val safeTitle = UrlSecurity.sanitizeFilename(title)
        val fileName = if (safeTitle.lowercase().endsWith(".$rawExt")) safeTitle else "$safeTitle.$rawExt"
        var outFile = File(saveDir, fileName)
        var idx = 1
        while (outFile.exists()) {
            val stem = fileName.substringBeforeLast('.')
            outFile = File(saveDir, "$stem ($idx).$rawExt")
            idx++
        }

        val now = System.currentTimeMillis()
        val record = DownloadRecord(
            id = UUID.randomUUID().toString(),
            url = url,
            title = title,
            source = source,
            thumbnail = thumb,
            format = rawExt.uppercase(),
            quality = quality,
            formatId = formatId,
            isAudioOnly = isAudio,
            isDirect = isDirect,
            fileName = outFile.name,
            filePath = outFile.absolutePath,
            totalBytes = sizeVal,
            downloadedBytes = 0,
            speedBytesPerSec = 0.0,
            status = "queued",
            error = null,
            createdAt = now,
            updatedAt = now
        )
        db.upsertDownload(record)
        broadcastUpdate()
        startRecord(record, convertAudio)
    }

    private fun startRecord(record: DownloadRecord, convertAudio: String? = null) {
        activeCount.add(record.id)
        executor.submit {
            try {
                val running = record.copy(status = "downloading", error = null, updatedAt = System.currentTimeMillis())
                db.upsertDownload(running)
                broadcastUpdate()
                updateNotification(running.fileName, 0, true)

                if (record.isDirect || record.formatId == "direct") {
                    runDirect(running)
                } else {
                    runYtDlp(running, convertAudio)
                }
            } catch (e: Exception) {
                val failed = record.copy(
                    status = if (cancelledIds.contains(record.id)) "cancelled" else if (pausedIds.contains(record.id)) "paused" else "failed",
                    error = if (cancelledIds.contains(record.id) || pausedIds.contains(record.id)) null else e.message,
                    speedBytesPerSec = 0.0,
                    updatedAt = System.currentTimeMillis()
                )
                db.upsertDownload(failed)
                broadcastUpdate()
            } finally {
                activeCount.remove(record.id)
                if (activeCount.isEmpty()) {
                    stopForeground(STOP_FOREGROUND_REMOVE)
                    stopSelf()
                }
            }
        }
    }

    private fun runDirect(record: DownloadRecord) {
        UrlSecurity.validateRemoteUrl(record.url)
        val partFile = File("${record.filePath}.part")
        val existing = if (partFile.exists()) partFile.length() else 0L

        val reqBuilder = Request.Builder().url(record.url).header("User-Agent", "CRABBIQ/1.0")
        if (existing > 0) reqBuilder.header("Range", "bytes=$existing-")

        client.newCall(reqBuilder.build()).execute().use { res ->
            if (!res.isSuccessful && res.code != 206) throw IllegalStateException("HTTP ${res.code}")
            val isPartial = res.code == 206
            val startOffset = if (isPartial) existing else 0L
            val contentLen = res.body?.contentLength()?.takeIf { it > 0 }
            val total = contentLen?.let { startOffset + it } ?: record.totalBytes
            val bodyStream = res.body?.byteStream() ?: throw IllegalStateException("Empty body")

            val speedLimitBps = (db.getSettings().speedLimitKbps * 1024L).coerceAtLeast(0L)
            var downloaded = startOffset
            var lastTick = System.currentTimeMillis()
            var lastBytes = downloaded

            FileOutputStream(partFile, isPartial).use { fos ->
                val buf = ByteArray(16384)
                var windowStart = System.currentTimeMillis()
                var windowBytes = 0L

                while (true) {
                    if (cancelledIds.contains(record.id) || pausedIds.contains(record.id)) {
                        throw InterruptedException("Stopped")
                    }
                    val read = bodyStream.read(buf)
                    if (read == -1) break
                    fos.write(buf, 0, read)
                    downloaded += read

                    if (speedLimitBps > 0) {
                        windowBytes += read
                        val elapsedMs = System.currentTimeMillis() - windowStart
                        val expectedMs = (windowBytes * 1000L) / speedLimitBps
                        if (expectedMs > elapsedMs) {
                            Thread.sleep(expectedMs - elapsedMs)
                        }
                        if (elapsedMs >= 1000) {
                            windowStart = System.currentTimeMillis()
                            windowBytes = 0
                        }
                    }

                    val now = System.currentTimeMillis()
                    if (now - lastTick >= 450) {
                        val dt = (now - lastTick) / 1000.0
                        val speed = (downloaded - lastBytes) / dt
                        lastTick = now
                        lastBytes = downloaded
                        val updated = record.copy(
                            totalBytes = total,
                            downloadedBytes = downloaded,
                            speedBytesPerSec = speed,
                            status = "downloading",
                            updatedAt = now
                        )
                        db.upsertDownload(updated)
                        broadcastUpdate()
                        val pct = if (total != null && total > 0) ((downloaded * 100) / total).toInt() else 0
                        updateNotification(record.fileName, pct, total == null)
                    }
                }
            }

            val finalFile = File(record.filePath)
            partFile.renameTo(finalFile)
            MediaScannerConnection.scanFile(this, arrayOf(finalFile.absolutePath), null, null)

            val done = record.copy(
                totalBytes = finalFile.length(),
                downloadedBytes = finalFile.length(),
                speedBytesPerSec = 0.0,
                status = "completed",
                updatedAt = System.currentTimeMillis()
            )
            db.upsertDownload(done)
            broadcastUpdate()
            postCompletedNotification(done.fileName, done.id.hashCode())
        }
    }

    private fun runYtDlp(record: DownloadRecord, convertAudio: String?) {
        val outFile = File(record.filePath)
        val stem = outFile.nameWithoutExtension
        val parentDir = outFile.parentFile ?: filesDir
        val audioTemplate = File(parentDir, "$stem.%(ext)s").absolutePath

        val req = YoutubeDLRequest(record.url).apply {
            addOption("--no-playlist")
            addOption("--continue")
            addOption("-o", if (record.isAudioOnly) audioTemplate else record.filePath)
            val limit = db.getSettings().speedLimitKbps
            if (limit > 0) addOption("--limit-rate", "${limit}K")
            if (!convertAudio.isNullOrBlank()) {
                addOption("-f", "bestaudio/best")
                addOption("-x")
                addOption("--audio-format", convertAudio)
            } else if (record.isAudioOnly) {
                addOption("-f", if (record.formatId != "best") record.formatId else "bestaudio/best")
            } else if (record.formatId != "best") {
                addOption("-f", record.formatId)
                addOption("--merge-output-format", record.format.lowercase())
            } else {
                addOption("-f", "bestvideo+bestaudio/best")
                addOption("--merge-output-format", "mp4")
            }
        }

        var lastNotifAt = 0L
        YoutubeDL.getInstance().execute(req, record.id) { progress, _, _ ->
            val pct = progress.toInt().coerceIn(0, 100)
            val total = record.totalBytes
            val dl = if (total != null && total > 0) (total * pct) / 100 else 0L
            val now = System.currentTimeMillis()
            val updated = record.copy(
                downloadedBytes = dl,
                status = "downloading",
                updatedAt = now
            )
            db.upsertDownload(updated)
            broadcastUpdate()
            if (now - lastNotifAt >= 450) {
                lastNotifAt = now
                val indeterminate = progress < 0f || total == null
                updateNotification(record.fileName, pct, indeterminate)
            }
        }

        val resolvedFile = if (File(record.filePath).exists()) {
            File(record.filePath)
        } else {
            parentDir.listFiles()?.firstOrNull {
                it.name.startsWith("$stem.") && !it.name.endsWith(".part")
            } ?: File(record.filePath)
        }
        if (resolvedFile.exists()) {
            MediaScannerConnection.scanFile(this, arrayOf(resolvedFile.absolutePath), null, null)
        }
        val finalSize = if (resolvedFile.exists()) resolvedFile.length() else (record.totalBytes ?: 0L)
        val done = record.copy(
            fileName = resolvedFile.name,
            filePath = resolvedFile.absolutePath,
            format = resolvedFile.extension.uppercase().ifBlank { record.format },
            totalBytes = finalSize,
            downloadedBytes = finalSize,
            speedBytesPerSec = 0.0,
            status = "completed",
            updatedAt = System.currentTimeMillis()
        )
        db.upsertDownload(done)
        broadcastUpdate()
        postCompletedNotification(done.fileName, done.id.hashCode())
    }

    private fun broadcastUpdate() {
        sendBroadcast(Intent(ACTION_BROADCAST_UPDATE).setPackage(packageName))
    }

    private fun startForegroundWithText(text: String) {
        val pi = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE
        )
        val notif = NotificationCompat.Builder(this, CrabbiqApp.DOWNLOAD_CHANNEL_ID)
            .setSmallIcon(R.drawable.crabbiq_logo)
            .setContentTitle("CRABBIQ")
            .setContentText(text)
            .setContentIntent(pi)
            .setOngoing(true)
            .build()
        startForeground(FOREGROUND_NOTIF_ID, notif)
    }

    private fun updateNotification(title: String, progress: Int, indeterminate: Boolean) {
        if (!db.getSettings().backgroundNotifications) return
        val nm = getSystemService(NotificationManager::class.java)
        val pi = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        val notif = NotificationCompat.Builder(this, CrabbiqApp.DOWNLOAD_CHANNEL_ID)
            .setSmallIcon(R.drawable.crabbiq_logo)
            .setContentTitle(title)
            .setContentText(if (indeterminate) "Downloading..." else "$progress% downloaded")
            .setProgress(100, progress, indeterminate)
            .setContentIntent(pi)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .build()
        nm.notify(FOREGROUND_NOTIF_ID, notif)
    }

    private fun postCompletedNotification(fileName: String, notifId: Int) {
        if (!db.getSettings().backgroundNotifications) return
        val nm = getSystemService(NotificationManager::class.java)
        val pi = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        val notif = NotificationCompat.Builder(this, CrabbiqApp.DOWNLOAD_CHANNEL_ID)
            .setSmallIcon(R.drawable.crabbiq_logo)
            .setContentTitle("Download complete")
            .setContentText(fileName)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build()
        nm.notify(notifId, notif)
    }
}
