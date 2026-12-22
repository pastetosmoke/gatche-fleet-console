"""Create a synthetic Wall4 local test asset. Does not overwrite existing media."""
from pathlib import Path
from shutil import which
import subprocess

out = Path(__file__).resolve().with_name("wall4.mp4")
if out.exists():
    raise SystemExit(f"Already exists; leaving unchanged: {out}")
ffmpeg = which("ffmpeg")
if not ffmpeg:
    raise SystemExit("Install FFmpeg and add it to PATH.")
subprocess.run([ffmpeg, "-nostdin", "-n", "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", "testsrc2=size=960x1200:rate=30:duration=20",
    "-map", "0:v:0", "-an", "-c:v", "libx264", "-preset", "fast",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)], check=True)
print("Created synthetic test video:", out)
