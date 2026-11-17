package com.pocketpal

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.util.Base64
import com.facebook.react.bridge.*
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.math.max

class ImageUtilsModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "ImageUtils"

  @ReactMethod
  fun resizeAndEncode(
      filePath: String,
      maxLongEdge: Int,
      quality: Int,
      promise: Promise
  ) {
    try {
      val cleanPath = if (filePath.startsWith("file://")) {
        filePath.substring(7)
      } else {
        filePath
      }
      val file = File(cleanPath)
      if (!file.exists()) {
        promise.reject("FILE_NOT_FOUND", "Source image file not found: $filePath")
        return
      }

      // 1. Measure dimensions without full decode
      val boundsOptions = BitmapFactory.Options().apply {
        inJustDecodeBounds = true
      }
      BitmapFactory.decodeFile(cleanPath, boundsOptions)
      val origWidth = boundsOptions.outWidth
      val origHeight = boundsOptions.outHeight

      if (origWidth <= 0 || origHeight <= 0) {
        file.delete()
        promise.reject("INVALID_IMAGE", "Could not decode image bounds from $filePath")
        return
      }

      // 2. Compute inSampleSize for downsampling
      val maxDim = max(origWidth, origHeight)
      var inSampleSize = 1
      while ((maxDim / (inSampleSize * 2)) >= maxLongEdge) {
        inSampleSize *= 2
      }

      val decodeOptions = BitmapFactory.Options().apply {
        this.inSampleSize = inSampleSize
        inPreferredConfig = Bitmap.Config.ARGB_8888
      }

      val decodedBitmap = BitmapFactory.decodeFile(cleanPath, decodeOptions)
      if (decodedBitmap == null) {
        file.delete()
        promise.reject("DECODE_FAILED", "Failed to decode bitmap from $filePath")
        return
      }

      // 3. Read EXIF orientation to keep image upright
      var rotationDegrees = 0f
      try {
        val exif = ExifInterface(cleanPath)
        val orientation = exif.getAttributeInt(
            ExifInterface.TAG_ORIENTATION,
            ExifInterface.ORIENTATION_NORMAL
        )
        rotationDegrees = when (orientation) {
          ExifInterface.ORIENTATION_ROTATE_90 -> 90f
          ExifInterface.ORIENTATION_ROTATE_180 -> 180f
          ExifInterface.ORIENTATION_ROTATE_270 -> 270f
          else -> 0f
        }
      } catch (ignored: Exception) {
      }

      // Delete the high-res original file immediately per brief requirements
      file.delete()

      // 4. Calculate exact scaling to target maxLongEdge
      val currentMax = max(decodedBitmap.width, decodedBitmap.height)
      val scaleFactor = if (currentMax > maxLongEdge) {
        maxLongEdge.toFloat() / currentMax.toFloat()
      } else {
        1.0f
      }

      val matrix = Matrix()
      if (scaleFactor != 1.0f) {
        matrix.postScale(scaleFactor, scaleFactor)
      }
      if (rotationDegrees != 0f) {
        matrix.postRotate(rotationDegrees)
      }

      val scaledBitmap = if (scaleFactor != 1.0f || rotationDegrees != 0f) {
        val transformed = Bitmap.createBitmap(
            decodedBitmap,
            0,
            0,
            decodedBitmap.width,
            decodedBitmap.height,
            matrix,
            true
        )
        if (transformed != decodedBitmap) {
          decodedBitmap.recycle()
        }
        transformed
      } else {
        decodedBitmap
      }

      // 5. Compress to JPEG
      val outputStream = ByteArrayOutputStream()
      scaledBitmap.compress(Bitmap.CompressFormat.JPEG, quality.coerceIn(10, 100), outputStream)
      val jpegBytes = outputStream.toByteArray()
      val base64Data = Base64.encodeToString(jpegBytes, Base64.NO_WRAP)

      val finalWidth = scaledBitmap.width
      val finalHeight = scaledBitmap.height
      scaledBitmap.recycle()

      val result = Arguments.createMap().apply {
        putString("base64", "data:image/jpeg;base64,$base64Data")
        putInt("width", finalWidth)
        putInt("height", finalHeight)
        putInt("originalWidth", origWidth)
        putInt("originalHeight", origHeight)
        putInt("byteSize", jpegBytes.size)
      }

      promise.resolve(result)
    } catch (e: Exception) {
      try {
        val cleanPath = if (filePath.startsWith("file://")) filePath.substring(7) else filePath
        File(cleanPath).delete()
      } catch (ignored: Exception) {}
      promise.reject("RESIZE_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun deleteFile(filePath: String, promise: Promise) {
    try {
      val cleanPath = if (filePath.startsWith("file://")) filePath.substring(7) else filePath
      val file = File(cleanPath)
      val deleted = if (file.exists()) file.delete() else true
      promise.resolve(deleted)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }
}
