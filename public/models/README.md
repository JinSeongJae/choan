# 3D 캐릭터 모델 (VRM)

여기에 VRoid Studio 등에서 만든 `.vrm` 파일을 넣고 `manifest.json`에 적으면, 대화 장면에서 3D 캐릭터로 나옵니다.
맞는 모델이 없거나 3D를 그릴 수 없는 기기에서는 기존 그림이 나옵니다.

```json
[
  { "file": "boss-40s.vrm", "ageBands": ["40s", "50s"], "genders": ["male"], "keywords": ["팀장", "상사", "부장"] },
  { "file": "mom-50s.vrm", "ageBands": ["50s", "60s"], "genders": ["female"], "keywords": ["엄마", "어머니", "시어머니"] }
]
```

- 표정은 VRM 기본 표정(happy, angry, sad, relaxed, blink)을 씁니다. VRoid Studio로 만든 모델에는 기본으로 들어 있습니다.
- 파일이 크면 휴대폰에서 늦게 뜹니다. 내보낼 때 텍스처 크기를 줄이고(예: 1024), 폴리곤 수를 줄이세요.
- 모델을 공개 저장소·배포 사이트에 올리기 전에 그 모델과 사용한 파츠의 이용 조건을 확인하세요.
