from io import BytesIO
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from vericlaim.main import app
from vericlaim.vision import Detection, predict_detections

client = TestClient(app)
claim = {
    "policy_id": "POL-SYN-AUTO-001",
    "incident_date": "2026-11-17",
    "incident_type": "collision",
    "description": "Lateral impact while parking.",
    "estimated_amount_eur": "1850",
}


@pytest.mark.parametrize(
    ("boxes", "expected"),
    [
        ([(0.1, 0.2, 0.5, 0.6)], "analyzed"),
        ([], "analyzed"),
        ([(0.5, 0.2, 0.1, 0.6)], "rejected"),
        (None, "unavailable"),
    ],
)
def test_photo_upload_adds_only_valid_detections(boxes, expected, monkeypatch, tmp_path):
    weights = tmp_path / "damage.pt"
    weights.touch()
    monkeypatch.setenv("YOLO_WEIGHTS", str(weights))
    monkeypatch.delenv("LLM_MODEL", raising=False)
    png = BytesIO()
    Image.new("RGB", (32, 32)).save(png, format="PNG")

    def predict(configured_weights, photo):
        assert configured_weights == weights
        assert photo.mode == "RGB"
        if boxes is None:
            raise RuntimeError("model failed")
        return [Detection(label="dent", confidence=0.8, box_xyxy=box) for box in boxes]

    monkeypatch.setattr("vericlaim.vision.predict_detections", predict)
    response = client.post("/api/claims", data=claim, files={
        "photo": ("door.png", png.getvalue(), "image/png"),
        "estimate": ("quote.txt", b"Total: 1850 EUR\nDate: 2026-11-18", "text/plain"),
    })
    assert response.status_code == 200
    result = response.json()
    assert result["photo_analysis"]["status"] == expected
    assert result["decision"]["eligible_amount_eur"] == "1550"
    images = [item for item in result["evidence_store"]["evidences"] if item["source_type"] == "image"]
    if expected == "analyzed":
        assert images == [result["photo_analysis"]["evidence"]]
        assert images[0]["source_ref"] == "door.png"
        assert images[0]["attributes"]["detections"] == [
            {"label": "dent", "confidence": 0.8, "box_xyxy": list(box)} for box in boxes
        ]
        if not boxes:
            assert "does not establish an absence of damage" in images[0]["claim"]
    else:
        assert not images


def test_invalid_photo_does_not_call_model(monkeypatch):
    monkeypatch.setenv("YOLO_WEIGHTS", "damage.pt")
    monkeypatch.delenv("LLM_MODEL", raising=False)

    def unexpected_request(*args, **kwargs):
        pytest.fail("Invalid image must not reach the model")

    monkeypatch.setattr("vericlaim.vision.predict_detections", unexpected_request)
    response = client.post(
        "/api/claims", data=claim, files={"photo": ("fake.png", b"not an image", "image/png")},
    )
    assert response.status_code == 200
    assert response.json()["photo_analysis"]["status"] == "invalid_image"


def test_yolo_result_coordinates_are_normalized(monkeypatch, tmp_path):
    class Tensor:
        def __init__(self, values):
            self.values = values

        def tolist(self):
            return self.values

    def predict(**kwargs):
        assert kwargs["imgsz"] == 640
        return [SimpleNamespace(
            names={0: "scratch"},
            boxes=SimpleNamespace(
                cls=Tensor([0]), conf=Tensor([0.75]), xyxyn=Tensor([[0.1, 0.2, 0.7, 0.8]]),
            ),
        )]

    monkeypatch.setattr("vericlaim.vision.load_detector", lambda weights: SimpleNamespace(predict=predict))
    detections = predict_detections(tmp_path / "damage.pt", Image.new("RGB", (32, 32)))
    assert detections == [Detection(label="scratch", confidence=0.75, box_xyxy=(0.1, 0.2, 0.7, 0.8))]
