# GullyCast Voice Clone Space (XTTS-v2, free CPU)

User ki apni awaaz se AI commentary ka backend — HuggingFace Spaces ke **free CPU tier** pe self-hosted XTTS-v2.

## Kaise deploy karo (10 minute)

1. huggingface.co pe account banao (free).
2. New Space → Name: `gullycast-voice-clone` → SDK: **Docker** → Visibility: **Private** (token guard bhi laga dena).
3. Is folder ke teeno files upload karo: `Dockerfile`, `requirements.txt`, `app.py`.
4. Settings → Secrets me `SPACE_TOKEN` set karo (koi random string — Dockerfile me optional hai, strict hona chahiye prod me).
5. Build ~10-15 min leega (Torch + model download). Baad me "Runtime → Running" dikhega.
6. Space URL note karo — `https://<username>-gullycast-voice-clone.hf.space`

## API server hook-up

GullyCast API (Render/Railway) ke env vars:

```
XTTS_SPACE_URL=https://<username>-gullycast-voice-clone.hf.space
XTTS_SPACE_TOKEN=<wahi SPACE_TOKEN string>
```

Iske baad profile page se jis user ne sample record kiya, match owner ke matching me commentary 'Meri Awaaz (voice clone)' voice me chalne lagti hai.

## Test (sample curl)

```bash
curl https://<space-url>/health
curl -X POST https://<space-url>/synthesize \
  -H "Authorization: Bearer $SPACE_TOKEN" \
  -F "text=yeh thoda shayari wali baat" -F "language=hi" \
  -F "sample=@sample.wav" -o out.wav
```

## Honest tradeoffs (free tier)

- Warm request: text ki lambai hisaab se ~10-40 sec/line
- Space idle pe 48h baad sleep — pehli request ~2 min khali taak (cold start)
- Single replica — parallel lines queue hoga
- 2 vCPU / 16GB RAM free tier

## License warning

XTTS-v2 model license = **Coqui Public Model License (CPML)** — **non-commercial use only**.
Product mone-texteta nahi hai/monetization plan hai to kisi aur Apache/MIT TTS pe shift karna hoga
(us samay Edge-TTS preset voices default fallback already me hai).
