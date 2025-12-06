from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import tensorflow as tf
import numpy as np
from PIL import Image
import requests
from io import BytesIO
import os
import logging
import base64
import re

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI()

# Add CORS middleware to allow requests from Chrome extension
app.add_middleware(
    CORSMiddleware,
    allow_origins=["chrome-extension://*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Specify the path to the model file
model_path = './stegano.h5'
if not os.path.isfile(model_path):
    raise FileNotFoundError(f"Model file not found at: {os.path.abspath(model_path)}. Please ensure 'stegano.h5' is in the imageguard-backend/ directory.")

# Load the trained model
try:
    model = tf.keras.models.load_model(model_path)
except Exception as e:
    logger.error(f"Failed to load model: {str(e)}")
    raise

class ImageRequest(BaseModel):
    url: str

def preprocess_image(image, img_height=224, img_width=224):
    try:
        # Resize to 224x224
        image_resized = image.resize((img_height, img_width))
        # Convert to grayscale
        image_resized = image_resized.convert('L')
        # Convert to numpy array and normalize
        img_array = np.array(image_resized) / 255.0
        # Add batch and channel dimensions
        img_array = np.expand_dims(img_array, axis=0)  # Shape: (1, 224, 224)
        img_array = np.expand_dims(img_array, axis=-1)  # Shape: (1, 224, 224, 1)
        return img_array
    except Exception as e:
        logger.error(f"Error preprocessing image: {str(e)}")
        raise

@app.post("/scan")
async def scan_image(request: ImageRequest):
    try:
        logger.info(f"Received scan request for URL: {request.url[:50]}...")
        # Check if the URL is a base64 data URL
        if request.url.startswith("data:image"):
            # Extract the base64 data
            match = re.match(r"data:image/[a-z]+;base64,(.+)", request.url)
            if not match:
                raise HTTPException(status_code=400, detail="Invalid base64 data URL")
            base64_string = match.group(1)
            # Decode base64 data
            image_data = base64.b64decode(base64_string)
            image = Image.open(BytesIO(image_data))
        else:
            # Download the image without strict extension validation
            response = requests.get(request.url, timeout=10)
            response.raise_for_status()
            # Verify content type is an image
            content_type = response.headers.get('content-type', '')
            if not content_type.startswith('image/'):
                raise HTTPException(status_code=400, detail="URL does not return an image")
            image = Image.open(BytesIO(response.content))
        
        # Preprocess the image
        image_array = preprocess_image(image)
        
        # Run inference
        prediction = model.predict(image_array)
        score = prediction[0][0]
        # Match reference script's logic: >0.5 is benign, <=0.5 is malicious
        result = 'benign' if score > 0.5 else 'malicious'
        logger.info(f"Scan result: {result} with confidence {score:.2f}")
        
        return {"result": result, "confidence": float(score)}
    except HTTPException as e:
        raise e
    except Exception as e:
        logger.error(f"Error in /scan endpoint: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to scan image: {str(e)}")