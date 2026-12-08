import zlib
import re
import cv2
import numpy as np

# Load the decompressed stream from extracted_logo.raw
with open('c:/cabosystems-field-service/extracted_logo.raw', 'rb') as f:
    raw = f.read()

width = 720
height = 294
colors = 3
bpp = colors

# PNG TIFF/PNG Predictor 12 (PNG filters on each scanline: filter byte followed by width * colors)
row_len = 1 + width * colors
img = np.zeros((height, width, colors), dtype=np.uint8)

# Decode PNG filter
prev_row = np.zeros(width * colors, dtype=np.uint8)
for y in range(height):
    start = y * row_len
    filter_type = raw[start]
    current = np.frombuffer(raw[start + 1: start + row_len], dtype=np.uint8).copy()
    
    if filter_type == 0: # None
        pass
    elif filter_type == 1: # Sub
        for i in range(bpp, len(current)):
            current[i] = (int(current[i]) + int(current[i - bpp])) % 256
    elif filter_type == 2: # Up
        current = (current.astype(np.int32) + prev_row.astype(np.int32)) % 256
        current = current.astype(np.uint8)
    elif filter_type == 3: # Average
        for i in range(len(current)):
            left = current[i - bpp] if i >= bpp else 0
            up = prev_row[i]
            current[i] = (int(current[i]) + (int(left) + int(up)) // 2) % 256
    elif filter_type == 4: # Paeth
        for i in range(len(current)):
            a = current[i - bpp] if i >= bpp else 0
            b = prev_row[i]
            c = prev_row[i - bpp] if i >= bpp else 0
            p = int(a) + int(b) - int(c)
            pa = abs(p - int(a))
            pb = abs(p - int(b))
            pc = abs(p - int(c))
            if pa <= pb and pa <= pc:
                pr = a
            elif pb <= pc:
                pr = b
            else:
                pr = c
            current[i] = (int(current[i]) + int(pr)) % 256
    
    prev_row = current
    img[y, :, :] = current.reshape((width, colors))

# Convert RGB to BGR for OpenCV
img_bgr = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
cv2.imwrite('c:/cabosystems-field-service/cabo_systems_logo.png', img_bgr)
print('Successfully extracted Cabo Systems official logo: 720x294 px!')
