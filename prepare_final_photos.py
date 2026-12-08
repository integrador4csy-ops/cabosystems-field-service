import cv2
import numpy as np
import os
import base64

os.makedirs('c:/cabosystems-field-service/final_photos', exist_ok=True)

# 1. First 8 employees get the 200x200 high-res photos from PDF 1
pdf1_photos = {
    0: 'c:/cabosystems-field-service/extracted_pdf1/img_1.jpg', # Carlos
    1: 'c:/cabosystems-field-service/extracted_pdf1/img_2.jpg', # Alessandra
    2: 'c:/cabosystems-field-service/extracted_pdf1/img_4.jpg', # Daniel
    3: 'c:/cabosystems-field-service/extracted_pdf1/img_5.jpg', # Hector Aaron
    4: 'c:/cabosystems-field-service/extracted_pdf1/img_6.jpg', # Luis Eduardo (High-Res 200x200!)
    5: 'c:/cabosystems-field-service/extracted_pdf1/img_7.jpg', # Juan Jose
    6: 'c:/cabosystems-field-service/extracted_pdf1/img_8.jpg', # Eduardo
    7: 'c:/cabosystems-field-service/extracted_pdf1/img_9.jpg', # Sebastian
}

# 2. For the other employees, take the raw photo from PDF 2, clean up gently
pdf2_photos = {
    8: 'c:/cabosystems-field-service/extracted_photos/photo_9.jpg',   # Gerardo Sandoval
    9: 'c:/cabosystems-field-service/extracted_photos/photo_10.jpg',  # Maria Martinez
    10: None, # Maximo (no photo)
    11: 'c:/cabosystems-field-service/extracted_photos/photo_11.jpg', # Martha Patricia
    12: 'c:/cabosystems-field-service/extracted_photos/photo_12.jpg', # Cinthya Carolina
    13: 'c:/cabosystems-field-service/extracted_photos/photo_13.jpg', # Juan Carlos
    14: 'c:/cabosystems-field-service/extracted_photos/photo_14.jpg', # Jose Luis Guzman
    15: 'c:/cabosystems-field-service/extracted_photos/photo_15.jpg', # Gerardo Jacome
    16: 'c:/cabosystems-field-service/extracted_photos/photo_16.jpg', # Pedro Luis Norzagaray
    17: 'c:/cabosystems-field-service/extracted_photos/photo_17.jpg', # Samuel Hernandez
    18: 'c:/cabosystems-field-service/extracted_photos/photo_18.jpg', # Jesus Roberto Martinez
    19: 'c:/cabosystems-field-service/extracted_photos/photo_19.jpg', # Mariann Yamilet Sierra
    20: None # Gerson Cosme (no photo)
}

for i in range(21):
    src = pdf1_photos.get(i) or pdf2_photos.get(i)
    if src and os.path.exists(src):
        img = cv2.imread(src)
        dst = f'c:/cabosystems-field-service/final_photos/emp_{i}.jpg'
        # Save at maximum 100% quality without any weird filter
        cv2.imwrite(dst, img, [int(cv2.IMWRITE_JPEG_QUALITY), 100])
        print(f'Employee {i}: {src} -> {img.shape}')

print('All 21 final photos prepared!')
