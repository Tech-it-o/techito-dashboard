"""RVC worker: แปลงเสียงด้วย infer-rvc-python ในโปรเซสแยกจากเซิร์ฟเวอร์หลัก

ทำไมต้องแยกโปรเซส: faiss (ที่ RVC ใช้) กับ torch (ที่ Wayu ใช้) ต่างพก OpenMP ของตัวเองมา
ถ้าอยู่โปรเซสเดียวกันบน macOS จะ segfault หรือ deadlock ค้างทั้งเซิร์ฟเวอร์
แยกโปรเซสแล้ว Wayu ใช้ thread ได้เต็มที่ และถ้า worker ค้าง เซิร์ฟเวอร์หลักแค่ปิดแล้วเปิด worker ใหม่

ห้าม import torch / faiss / infer_rvc_python ที่ระดับโมดูล: ต้องตั้ง env ก่อน import ในโปรเซสลูก
"""

from __future__ import annotations

import os


def serve(conn, rmvpe_path: str) -> None:
    """วนรับงานจาก conn: (audio float32, sr, tag, pth, index, pitch) → ('ok', audio int16-scale, sr) หรือ ('err', ข้อความ, 0)"""
    os.environ["OMP_NUM_THREADS"] = "1"
    os.environ["KMP_DUPLICATE_LIB_OK"] = "TRUE"

    import faiss
    import numpy as np
    from infer_rvc_python import BaseLoader

    faiss.omp_set_num_threads(1)
    loader = BaseLoader(only_cpu=False, rmvpe_path=rmvpe_path, preload_models=True)  # โหลด HuBERT/RMVPE ตั้งแต่เริ่ม
    conn.send(("ready", None, 0))

    while True:
        msg = conn.recv()
        if msg is None:
            break
        audio, sr, tag, pth, index, pitch = msg
        try:
            if tag not in loader.model_config:
                loader.apply_conf(
                    tag=tag, file_model=pth, file_index=index or "",
                    pitch_algo="rmvpe", pitch_lvl=pitch, index_influence=0.66,
                    respiration_median_filtering=3, envelope_ratio=0.25, consonant_breath_protection=0.33,
                )
            out, out_sr = loader.generate_from_cache(audio_data=(np.asarray(audio, dtype=np.float32), sr), tag=tag)
            conn.send(("ok", np.asarray(out, dtype=np.float32), int(out_sr)))
        except Exception as e:  # ส่ง error กลับไป ไม่ให้ worker ตาย
            conn.send(("err", repr(e), 0))
