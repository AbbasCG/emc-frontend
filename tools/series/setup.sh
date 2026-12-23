#!/usr/bin/env bash
# تجهيز معمل «صفر واحد» في جلسة جديدة: bash tools/series/setup.sh   (المساحة ~2.5GB، لا يحتاج مفاتيح)
set -e; M=${SERIES_MODELS:-$HOME/.cache/series-models}; V=${SERIES_VENV:-$HOME/.cache/series-venv}; mkdir -p "$M"; G=https://github.com
command -v ffmpeg >/dev/null || { echo "ffmpeg غير موجود"; exit 1; }
get(){ [ -s "$M/$1" ] || { curl -fsSL -o "$M/$1.part" "$2" && mv "$M/$1.part" "$M/$1"; }; }
get rvm_mobilenetv3_fp32.onnx $G/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx &
get silero_vad.onnx $G/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx &
[ -d "$M/sherpa-onnx-whisper-turbo" ] || curl -fsSL $G/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-turbo.tar.bz2 | tar xj -C "$M" &
[ -x "$V/bin/python" ] || python3 -m venv "$V"; "$V/bin/pip" install -q numpy scipy pillow onnxruntime sherpa-onnx "bpy==5.3.1"
# لتأليف موسيقى جديدة فقط (music.py): apt-get install -y fluidsynth musescore-general-soundfont-small
wait; ls "$M"; echo "جاهز. شغّل الأدوات بـ $V/bin/python"
