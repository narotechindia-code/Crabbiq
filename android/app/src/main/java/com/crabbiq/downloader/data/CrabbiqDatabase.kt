package com.crabbiq.downloader.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.os.Environment
import java.io.File

data class DownloadRecord(
    val id: String,
    val url: String,
    val title: String,
    val source: String?,
    val thumbnail: String?,
    val format: String,
    val quality: String?,
    val formatId: String,
    val isAudioOnly: Boolean,
    val isDirect: Boolean,
    val fileName: String,
    val filePath: String,
    val totalBytes: Long?,
    val downloadedBytes: Long,
    val speedBytesPerSec: Double,
    val status: String,
    val error: String?,
    val createdAt: Long,
    val updatedAt: Long
)

data class AppSettings(
    val theme: String = "light",
    val accentColor: String = "#ED1218",
    val downloadDir: String = "",
    val defaultVideoFormat: String = "mp4",
    val defaultAudioFormat: String = "mp3",
    val preferredQuality: String = "best",
    val maxSimultaneousDownloads: Int = 2,
    val autoRetry: Boolean = true,
    val speedLimitKbps: Int = 0,
    val shareIntentEnabled: Boolean = true,
    val backgroundNotifications: Boolean = true,
    val clipboardMonitorEnabled: Boolean = true
)

class CrabbiqDatabase(context: Context) : SQLiteOpenHelper(context, "crabbiq.db", null, 1) {

    private val defaultDownloadDir: String = File(
        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
        "CRABBIQ"
    ).absolutePath

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS downloads (
                id TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                title TEXT NOT NULL,
                source TEXT,
                thumbnail TEXT,
                format TEXT NOT NULL,
                quality TEXT,
                formatId TEXT NOT NULL,
                isAudioOnly INTEGER DEFAULT 0,
                isDirect INTEGER DEFAULT 0,
                fileName TEXT NOT NULL,
                filePath TEXT NOT NULL,
                totalBytes INTEGER,
                downloadedBytes INTEGER DEFAULT 0,
                speedBytesPerSec REAL DEFAULT 0,
                status TEXT NOT NULL,
                error TEXT,
                createdAt INTEGER NOT NULL,
                updatedAt INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
            """.trimIndent()
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {}

    fun upsertDownload(item: DownloadRecord) {
        val cv = ContentValues().apply {
            put("id", item.id)
            put("url", item.url)
            put("title", item.title)
            put("source", item.source)
            put("thumbnail", item.thumbnail)
            put("format", item.format)
            put("quality", item.quality)
            put("formatId", item.formatId)
            put("isAudioOnly", if (item.isAudioOnly) 1 else 0)
            put("isDirect", if (item.isDirect) 1 else 0)
            put("fileName", item.fileName)
            put("filePath", item.filePath)
            if (item.totalBytes != null) put("totalBytes", item.totalBytes) else putNull("totalBytes")
            put("downloadedBytes", item.downloadedBytes)
            put("speedBytesPerSec", item.speedBytesPerSec)
            put("status", item.status)
            put("error", item.error)
            put("createdAt", item.createdAt)
            put("updatedAt", item.updatedAt)
        }
        writableDatabase.insertWithOnConflict("downloads", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun getAllDownloads(): List<DownloadRecord> {
        val list = mutableListOf<DownloadRecord>()
        readableDatabase.rawQuery("SELECT * FROM downloads ORDER BY createdAt DESC", null).use { c ->
            while (c.moveToNext()) {
                val totalIdx = c.getColumnIndexOrThrow("totalBytes")
                list.add(
                    DownloadRecord(
                        id = c.getString(c.getColumnIndexOrThrow("id")),
                        url = c.getString(c.getColumnIndexOrThrow("url")),
                        title = c.getString(c.getColumnIndexOrThrow("title")),
                        source = c.getString(c.getColumnIndexOrThrow("source")),
                        thumbnail = c.getString(c.getColumnIndexOrThrow("thumbnail")),
                        format = c.getString(c.getColumnIndexOrThrow("format")),
                        quality = c.getString(c.getColumnIndexOrThrow("quality")),
                        formatId = c.getString(c.getColumnIndexOrThrow("formatId")),
                        isAudioOnly = c.getInt(c.getColumnIndexOrThrow("isAudioOnly")) == 1,
                        isDirect = c.getInt(c.getColumnIndexOrThrow("isDirect")) == 1,
                        fileName = c.getString(c.getColumnIndexOrThrow("fileName")),
                        filePath = c.getString(c.getColumnIndexOrThrow("filePath")),
                        totalBytes = if (c.isNull(totalIdx)) null else c.getLong(totalIdx),
                        downloadedBytes = c.getLong(c.getColumnIndexOrThrow("downloadedBytes")),
                        speedBytesPerSec = c.getDouble(c.getColumnIndexOrThrow("speedBytesPerSec")),
                        status = c.getString(c.getColumnIndexOrThrow("status")),
                        error = c.getString(c.getColumnIndexOrThrow("error")),
                        createdAt = c.getLong(c.getColumnIndexOrThrow("createdAt")),
                        updatedAt = c.getLong(c.getColumnIndexOrThrow("updatedAt"))
                    )
                )
            }
        }
        return list
    }

    fun getDownloadById(id: String): DownloadRecord? = getAllDownloads().firstOrNull { it.id == id }

    fun deleteDownload(id: String) {
        writableDatabase.delete("downloads", "id = ?", arrayOf(id))
    }

    fun clearHistory() {
        writableDatabase.delete("downloads", "status IN ('completed', 'failed', 'cancelled')", null)
    }

    fun getSettings(): AppSettings {
        val map = mutableMapOf<String, String>()
        readableDatabase.rawQuery("SELECT key, value FROM settings", null).use { c ->
            while (c.moveToNext()) {
                map[c.getString(0)] = c.getString(1)
            }
        }
        return AppSettings(
            theme = map["theme"] ?: "light",
            accentColor = map["accentColor"] ?: "#ED1218",
            downloadDir = map["downloadDir"] ?: defaultDownloadDir,
            defaultVideoFormat = map["defaultVideoFormat"] ?: "mp4",
            defaultAudioFormat = map["defaultAudioFormat"] ?: "mp3",
            preferredQuality = map["preferredQuality"] ?: "best",
            maxSimultaneousDownloads = map["maxSimultaneousDownloads"]?.toIntOrNull() ?: 2,
            autoRetry = map["autoRetry"]?.toBooleanStrictOrNull() ?: true,
            speedLimitKbps = map["speedLimitKbps"]?.toIntOrNull() ?: 0,
            shareIntentEnabled = map["shareIntentEnabled"]?.toBooleanStrictOrNull() ?: true,
            backgroundNotifications = map["backgroundNotifications"]?.toBooleanStrictOrNull() ?: true,
            clipboardMonitorEnabled = map["clipboardMonitorEnabled"]?.toBooleanStrictOrNull() ?: true
        )
    }

    fun updateSettings(s: AppSettings) {
        val entries = mapOf(
            "theme" to s.theme,
            "accentColor" to s.accentColor,
            "downloadDir" to s.downloadDir,
            "defaultVideoFormat" to s.defaultVideoFormat,
            "defaultAudioFormat" to s.defaultAudioFormat,
            "preferredQuality" to s.preferredQuality,
            "maxSimultaneousDownloads" to s.maxSimultaneousDownloads.toString(),
            "autoRetry" to s.autoRetry.toString(),
            "speedLimitKbps" to s.speedLimitKbps.toString(),
            "shareIntentEnabled" to s.shareIntentEnabled.toString(),
            "backgroundNotifications" to s.backgroundNotifications.toString(),
            "clipboardMonitorEnabled" to s.clipboardMonitorEnabled.toString()
        )
        writableDatabase.beginTransaction()
        try {
            for ((k, v) in entries) {
                val cv = ContentValues().apply {
                    put("key", k)
                    put("value", v)
                }
                writableDatabase.insertWithOnConflict("settings", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
            }
            writableDatabase.setTransactionSuccessful()
        } finally {
            writableDatabase.endTransaction()
        }
    }
}
