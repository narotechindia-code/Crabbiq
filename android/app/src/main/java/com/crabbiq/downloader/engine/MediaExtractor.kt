package com.crabbiq.downloader.engine

import com.crabbiq.downloader.CrabbiqApp
import com.crabbiq.downloader.security.UrlSecurity
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLRequest
import okhttp3.OkHttpClient
import okhttp3.Request
import java.net.URL
import java.util.concurrent.TimeUnit

data class FormatOption(
    val id: String,
    val formatId: String,
    val label: String,
    val ext: String,
    val rawExt: String,
    val sizeBytes: Long?,
    val isAudioOnly: Boolean,
    val isDirect: Boolean,
    val convertToAudio: String? = null
)

data class MediaInfo(
    val url: String,
    val title: String,
    val source: String,
    val thumbnail: String?,
    val duration: Int?,
    val isDirect: Boolean,
    val videoFormats: List<FormatOption>,
    val audioFormats: List<FormatOption>,
    val moreFormats: List<FormatOption>
)

object MediaExtractor {
    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    fun extract(rawUrl: String): MediaInfo {
        val parsed = UrlSecurity.validateRemoteUrl(rawUrl)
        val cleanUrl = parsed.toString()

        val ready = CrabbiqApp.awaitYtDlpReady(25)
        var ytError: String? = if (!ready) CrabbiqApp.ytDlpInitError ?: "Extractor engine still initializing" else null

        if (ready) {
            try {
                val req = YoutubeDLRequest(cleanUrl).apply {
                    addOption("--no-playlist")
                }
                val info = YoutubeDL.getInstance().getInfo(req)
                val videoMap = linkedMapOf<Int, Pair<Int, FormatOption>>()
                val audioList = mutableListOf<FormatOption>()
                val moreList = mutableListOf<FormatOption>()

                info.formats?.forEach { f ->
                    val hasVideo = !f.vcodec.isNullOrBlank() && f.vcodec != "none"
                    val hasAudio = !f.acodec.isNullOrBlank() && f.acodec != "none"
                    val size = f.fileSize.takeIf { it > 0 } ?: f.fileSizeApproximate.takeIf { it > 0 }

                    if (hasVideo && f.height > 0) {
                        val score = (if (f.ext == "mp4") 1000 else 0) + (if (hasAudio) 500 else 0) + f.tbr.toInt()
                        val existing = videoMap[f.height]
                        if (existing == null || score > existing.first) {
                            val label = when {
                                f.height >= 2160 -> "4K (${f.height}p)"
                                f.height >= 1440 -> "2K (${f.height}p)"
                                f.height >= 1080 -> "1080p (FHD)"
                                f.height >= 720 -> "720p (HD)"
                                else -> "${f.height}p"
                            }
                            val fmtId = if (hasAudio) f.formatId ?: "best" else "${f.formatId}+bestaudio/best"
                            videoMap[f.height] = score to FormatOption(
                                id = "v-${f.height}",
                                formatId = fmtId,
                                label = label,
                                ext = "MP4",
                                rawExt = "mp4",
                                sizeBytes = size,
                                isAudioOnly = false,
                                isDirect = false
                            )
                        }
                    } else if (!hasVideo && hasAudio) {
                        val abr = f.abr.toInt()
                        audioList.add(
                            FormatOption(
                                id = "a-${f.formatId}",
                                formatId = f.formatId ?: "bestaudio",
                                label = if (abr > 0) "$abr kbps" else (f.formatNote ?: "Audio"),
                                ext = (f.ext ?: "m4a").uppercase(),
                                rawExt = f.ext ?: "m4a",
                                sizeBytes = size,
                                isAudioOnly = true,
                                isDirect = false
                            )
                        )
                    } else {
                        moreList.add(
                            FormatOption(
                                id = "m-${f.formatId}",
                                formatId = f.formatId ?: "best",
                                label = f.formatNote ?: f.formatId ?: "Format",
                                ext = (f.ext ?: "mp4").uppercase(),
                                rawExt = f.ext ?: "mp4",
                                sizeBytes = size,
                                isAudioOnly = false,
                                isDirect = false
                            )
                        )
                    }
                }

                val videos = videoMap.entries.sortedByDescending { it.key }.map { it.value.second }
                if (audioList.isNotEmpty()) {
                    audioList.add(
                        0,
                        FormatOption(
                            id = "a-mp3-best",
                            formatId = "bestaudio/best",
                            label = "Best Audio (MP3)",
                            ext = "MP3",
                            rawExt = "mp3",
                            sizeBytes = audioList.first().sizeBytes,
                            isAudioOnly = true,
                            isDirect = false,
                            convertToAudio = "mp3"
                        )
                    )
                }

                // If extractor returned no individual formats, still offer Best Quality
                if (videos.isEmpty() && audioList.isEmpty() && moreList.isEmpty()) {
                    moreList.add(
                        FormatOption(
                            id = "best",
                            formatId = "best",
                            label = "Best Available",
                            ext = (info.ext ?: "mp4").uppercase(),
                            rawExt = info.ext ?: "mp4",
                            sizeBytes = null,
                            isAudioOnly = false,
                            isDirect = false
                        )
                    )
                }

                val host = URL(cleanUrl).host.removePrefix("www.")
                return MediaInfo(
                    url = cleanUrl,
                    title = info.title ?: "Untitled Media",
                    source = info.extractorKey?.takeIf { it != "generic" } ?: host,
                    thumbnail = info.thumbnail,
                    duration = info.duration.takeIf { it > 0 },
                    isDirect = false,
                    videoFormats = videos,
                    audioFormats = audioList,
                    moreFormats = moreList
                )
            } catch (e: Exception) {
                ytError = e.message ?: "Media extraction failed"
            }
        }

        // Only fall back to direct file probe if the URL actually points to a downloadable file (not an HTML webpage)
        return probeDirect(cleanUrl, ytError)
    }

    private fun probeDirect(url: String, previousError: String?): MediaInfo {
        val req = Request.Builder().url(url).head().header("User-Agent", "CRABBIQ/1.0").build()
        httpClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) {
                throw IllegalStateException(previousError ?: "HTTP ${res.code}")
            }
            val contentType = res.header("Content-Type")?.substringBefore(';')?.trim()?.lowercase().orEmpty()
            // Never treat an HTML webpage as a downloadable .bin file
            if (contentType.startsWith("text/html") || contentType.startsWith("application/xhtml")) {
                throw IllegalStateException(
                    previousError ?: "Could not extract media streams from this webpage."
                )
            }

            val contentLength = res.header("Content-Length")?.toLongOrNull()?.takeIf { it > 0 }
            val pathName = URL(url).path.substringAfterLast('/').ifBlank { "download.bin" }
            val safeName = UrlSecurity.sanitizeFilename(pathName)
            val ext = safeName.substringAfterLast('.', "bin").lowercase()
            val isVideo = contentType.startsWith("video/")
            val isAudio = contentType.startsWith("audio/")

            val opt = FormatOption(
                id = "direct",
                formatId = "direct",
                label = if (isVideo) "Original Video" else if (isAudio) "Original Audio" else "Direct File",
                ext = ext.uppercase(),
                rawExt = ext,
                sizeBytes = contentLength,
                isAudioOnly = isAudio,
                isDirect = true
            )

            return MediaInfo(
                url = url,
                title = safeName,
                source = URL(url).host.removePrefix("www."),
                thumbnail = if (contentType.startsWith("image/")) url else null,
                duration = null,
                isDirect = true,
                videoFormats = if (isVideo) listOf(opt) else emptyList(),
                audioFormats = if (isAudio) listOf(opt) else emptyList(),
                moreFormats = listOf(opt)
            )
        }
    }
}
