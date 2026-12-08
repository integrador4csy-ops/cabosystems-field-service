import cv2
import os

os.makedirs('c:/cabosystems-field-service/smooth_highres_photos', exist_ok=True)

# Process all 19 photos with pure Lanczos-4 4x upscaling (300x400) - NO FILTERS, NO CONTRAST, 100% NATURAL
for i in range(1, 20):
    src = f'c:/cabosystems-field-service/extracted_photos/photo_{i}.jpg'
    if os.path.exists(src):
        img = cv2.imread(src)
        h, w = img.shape[:2]
        # 4x upscale to 300x400 with Lanczos-4 (smooth anti-aliased high resolution, no pixelation on zoom)
        highres = cv2.resize(img, (w * 4, h * 4), interpolation=cv2.INTER_LANCZOS4)
        dst = f'c:/cabosystems-field-service/smooth_highres_photos/photo_{i}.jpg'
        cv2.imwrite(dst, highres, [int(cv2.IMWRITE_JPEG_QUALITY), 98])

print("Generated smooth anti-aliased high-res photos for all 19 employees!")
