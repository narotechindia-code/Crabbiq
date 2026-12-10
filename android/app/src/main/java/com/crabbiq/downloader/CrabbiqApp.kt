package com.crabbiq.downloader

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import com.yausername.ffmpeg.FFmpeg
import com.yausername.youtubedl_android.YoutubeDL
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class CrabbiqApp : Application() {
    companion object {
        const val DOWNLOAD_CHANNEL_ID = "crabbiq_downloads"
        private val initLatch = CountDownLatch(1)

        @Volatile
        var isYtDlpReady: Boolean = false
            private set

        @Volatile
        var ytDlpInitError: String? = null
            private set

        fun awaitYtDlpReady(timeoutSeconds: Long = 20): Boolean {
            try {
                initLatch.await(timeoutSeconds, TimeUnit.SECONDS)
            } catch (_: InterruptedException) {}
            return isYtDlpReady
        }
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannels()
        Thread {
            try {
                YoutubeDL.getInstance().init(this)
                FFmpeg.getInstance().init(this)
                isYtDlpReady = true
                // Best-effort background update so Shorts/YouTube extractors stay current
                try {
                    YoutubeDL.getInstance().updateYoutubeDL(this, YoutubeDL.UpdateChannel.STABLE)
                } catch (_: Exception) {}
            } catch (e: Exception) {
                isYtDlpReady = false
                ytDlpInitError = e.message ?: "YoutubeDL initialization failed"
            } finally {
                initLatch.countDown()
            }
        }.start()
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                DOWNLOAD_CHANNEL_ID,
                "Downloads",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Active and completed CRABBIQ downloads"
            }
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(channel)
        }
    }
}
