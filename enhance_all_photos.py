import cv2
import numpy as np
import os

os.makedirs('c:/cabosystems-field-service/enhanced_photos', exist_ok=True)

def enhance_portrait(img):
    # 1. Denoise and reduce JPEG blocking
    denoised = cv2.bilateralFilter(img, d=7, sigmaColor=50, sigmaSpace=50)

    # 2. 4x Upscale using Lanczos4 interpolation
    h, w = img.shape[:2]
    target_w = w * 4 # 300px
    target_h = h * 4 # 400px
    upscaled = cv2.resize(denoised, (target_w, target_h), interpolation=cv2.INTER_LANCZOS4)

    # 3. Enhance contrast with CLAHE in LAB space
    lab = cv2.cvtColor(upscaled, cv2.COLOR_BGR2LAB)
    l, a, b = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=1.8, tileGridSize=(8, 8))
    l_enhanced = clahe.apply(l)
    enhanced_lab = cv2.merge([l_enhanced, a, b])
    enhanced_bgr = cv2.cvtColor(enhanced_lab, cv2.COLOR_LAB2BGR)

    # 4. Smart unsharp mask for crisp facial details (eyes, glasses, hair)
    blurred = cv2.GaussianBlur(enhanced_bgr, (0, 0), sigmaX=1.8)
    sharpened = cv2.addWeighted(enhanced_bgr, 1.45, blurred, -0.45, 0)

    return sharpened

for i in range(1, 20):
    src = f'c:/cabosystems-field-service/extracted_photos/photo_{i}.jpg'
    if os.path.exists(src):
        img = cv2.imread(src)
        if img is not None:
            enhanced = enhance_portrait(img)
            dst = f'c:/cabosystems-field-service/enhanced_photos/photo_{i}.jpg'
            cv2.imwrite(dst, enhanced, [int(cv2.IMWRITE_JPEG_QUALITY), 98])
            print(f'Enhanced photo {i}: {img.shape} -> {enhanced.shape}')
