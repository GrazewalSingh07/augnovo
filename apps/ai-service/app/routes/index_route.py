from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from ..services.indexer import index_document
from ..models.schemas import IndexResponse

router = APIRouter()

@router.post("/index", response_model=IndexResponse)
async def index_doc(
    file: UploadFile = File(...),
    bot_id: str = Form(...),
):
    if file.content_type != "application/pdf":
        raise HTTPException(status_code=400, detail="Only PDF files supported")

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Empty file")

    try:
        result = await index_document(file_bytes, file.filename, bot_id)
        return IndexResponse(**result)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Indexing failed: {str(e)}")
