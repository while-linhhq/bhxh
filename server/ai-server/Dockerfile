FROM pytorch/pytorch:2.4.0-cuda12.4-cudnn9-runtime

WORKDIR /app

# System deps for OpenCV and insightface
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1-mesa-glx libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
# Install torch with CUDA first (already in base image)
RUN pip install --no-cache-dir ultralytics insightface onnxruntime-gpu \
    gdown tensorboard torchreid \
    fastapi uvicorn[standard] python-multipart python-dotenv pydantic pydantic-settings fastapi-offline httpx \
    asyncpg sqlalchemy minio "redis[hiredis]" qdrant-client \
    numpy opencv-python-headless Pillow scipy

COPY . .

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
