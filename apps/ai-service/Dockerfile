FROM python:3.11-slim

WORKDIR /app

# Install system deps for PyMuPDF
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Install Python deps
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy app code + VectifyAI libs
COPY main.py .
COPY app/ ./app/
COPY pageindex_lib/ ./pageindex_lib/
COPY chatindex_lib/ ./chatindex_lib/
COPY condb_lib/ ./condb_lib/
COPY openkb_lib/ ./openkb_lib/

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
