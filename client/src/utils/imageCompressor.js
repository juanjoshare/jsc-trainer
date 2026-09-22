/**
 * Image Compression & Processing Utility
 * Ensures all uploaded images are compressed to high-quality WebP/JPEG under 1 MB.
 */

const createId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'img_' + Math.random().toString(36).slice(2, 11);

export function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Calculates byte size of a base64 Data URL string
 */
export function getDataUrlSizeBytes(dataUrl) {
  if (!dataUrl) return 0;
  const base64Index = dataUrl.indexOf(';base64,');
  if (base64Index === -1) return dataUrl.length;
  const base64String = dataUrl.slice(base64Index + 8);
  const padding = (base64String.match(/=+$/) || [''])[0].length;
  return Math.floor((base64String.length * 3) / 4) - padding;
}

/**
 * Compresses an image File or Blob to ensure it is under 1MB (1,048,576 bytes)
 * @param {File|Blob} file 
 * @param {Object} options 
 * @returns {Promise<{ id: string, dataUrl: string, name: string, sizeBytes: number, width: number, height: number }>}
 */
export async function compressImageFile(file, options = {}) {
  const maxSizeBytes = options.maxSizeBytes || 1024 * 1024; // 1 MB limit
  const maxDimension = options.maxDimension || 1600;

  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      return reject(new Error('Selected file is not a valid image.'));
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Failed to load image for processing.'));
      img.onload = () => {
        try {
          let { width, height } = img;

          // Scale down if dimensions exceed maxDimension
          if (width > maxDimension || height > maxDimension) {
            if (width > height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            return reject(new Error('Canvas context could not be created.'));
          }

          // Clear and draw image
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          // Test WebP support with fallback to JPEG
          let format = 'image/webp';
          let quality = 0.85;
          let dataUrl = canvas.toDataURL(format, quality);

          // If browser doesn't support WebP export (returns PNG fallback), use JPEG
          if (!dataUrl.startsWith('data:image/webp')) {
            format = 'image/jpeg';
            dataUrl = canvas.toDataURL(format, quality);
          }

          let sizeBytes = getDataUrlSizeBytes(dataUrl);

          // Iterative reduction if still > maxSizeBytes
          const qualitySteps = [0.75, 0.65, 0.50, 0.40, 0.30];
          let stepIdx = 0;

          while (sizeBytes > maxSizeBytes && stepIdx < qualitySteps.length) {
            quality = qualitySteps[stepIdx++];
            dataUrl = canvas.toDataURL(format, quality);
            sizeBytes = getDataUrlSizeBytes(dataUrl);
          }

          // If still larger, scale down resolution
          let scaleFactor = 0.8;
          while (sizeBytes > maxSizeBytes && (canvas.width > 300 && canvas.height > 300)) {
            const nextW = Math.round(canvas.width * scaleFactor);
            const nextH = Math.round(canvas.height * scaleFactor);
            const smallCanvas = document.createElement('canvas');
            smallCanvas.width = nextW;
            smallCanvas.height = nextH;
            const sCtx = smallCanvas.getContext('2d');
            sCtx.drawImage(canvas, 0, 0, nextW, nextH);

            canvas.width = nextW;
            canvas.height = nextH;
            ctx.drawImage(smallCanvas, 0, 0);

            dataUrl = canvas.toDataURL(format, 0.65);
            sizeBytes = getDataUrlSizeBytes(dataUrl);
          }

          resolve({
            id: createId(),
            dataUrl,
            name: file.name || 'image',
            sizeBytes,
            width: canvas.width,
            height: canvas.height
          });
        } catch (err) {
          reject(err);
        }
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}
