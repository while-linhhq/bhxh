# FastAPI AI Service

Layered layout is documented in `README.structure.md` (Cursor rule: `backend-fastapi-structure.mdc`).

## Môi trường conda (đã cấu hình khi bootstrap)

- **Tên env:** `bhxh-camera-ai`
- **Python:** `3.12`
- Dependencies đã được `pip install -r requirements.txt` trong env này khi chạy scaffold (chạy lại pip nếu bạn sửa file requirements).

## Quick start

```bash
conda activate bhxh-camera-ai
cd server/ai-server
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
