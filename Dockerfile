FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && mkdir /data
COPY server.py index.html ./
ENV CLINOTE_DB=/data/clinote.db PORT=8085 CLINOTE_DOCKER=1
EXPOSE 8085
CMD ["python", "server.py"]
