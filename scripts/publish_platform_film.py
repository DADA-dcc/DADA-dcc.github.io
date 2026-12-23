"""Add one reviewed short film to the local static site checkout."""

import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from html import escape


ROOT = Path(__file__).resolve().parents[1]
PLATFORMS = ("claude", "gemini", "muse")
LATEST = "<!-- platform-films:latest -->\n"
EMPTY = '<p class="lead" data-empty-films>当前没有可播放作品。</p>\n'
ARTICLE = re.compile(r'<article class="card" id="([a-z0-9-]+)" data-film-sha256="([a-f0-9]{64})">')


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def run_media(tool, source, *options):
    # Relative input names keep the temporary checkout path out of tool diagnostics.
    result = subprocess.run([tool, *options], cwd=source.parent, capture_output=True)
    if result.returncode:
        detail = result.stderr.decode("utf-8", errors="replace")
        for directory in (str(source.parent), source.parent.as_posix()):
            detail = re.sub(re.escape(directory) + r"[/\\]", "", detail, flags=re.IGNORECASE)
        detail = " ".join(detail.split())
        if len(detail) > 500:
            detail = detail[:499] + "…"
        raise ValueError(f"{tool}: {detail or f'exit code {result.returncode}'}")
    return result.stdout


def verify_media(video, poster):
    info = json.loads(run_media(
        "ffprobe", video, "-v", "error", "-show_entries",
        "format=format_name,duration:stream=codec_type,codec_name,pix_fmt,width,height:stream_disposition=attached_pic",
        "-of", "json", video.name,
    ))
    streams = info.get("streams", [])
    pictures = [stream for stream in streams if stream["codec_type"] == "video"
                and not stream.get("disposition", {}).get("attached_pic")]
    audio = [stream for stream in streams if stream["codec_type"] == "audio"]
    duration = float(info["format"].get("duration", "nan"))
    if "mp4" not in info["format"]["format_name"].split(",") or not math.isfinite(duration) or duration <= 0:
        raise ValueError("视频必须为具有有效时长的 MP4")
    if len(pictures) != 1 or pictures[0]["codec_name"] != "h264" or pictures[0].get("pix_fmt") != "yuv420p":
        raise ValueError("视频必须包含一条 H.264 / yuv420p 画面轨")
    if any(stream["codec_name"] != "aac" for stream in audio):
        raise ValueError("MP4 的音轨必须使用 AAC")
    with poster.open("rb") as stream:
        if stream.read(8) != b"\x89PNG\r\n\x1a\n":
            raise ValueError("海报必须为 PNG")
    for source, mapping in ((video, ["-map", "0:V:0", "-map", "0:a?"]), (poster, ["-map", "0:v:0"])):
        run_media("ffmpeg", source, "-nostdin", "-v", "error", "-xerror", "-abort_on", "empty_output",
                  "-i", source.name, *mapping, "-f", "null", "-")
    return pictures[0]["width"], pictures[0]["height"], duration


def film_card(args, digest, width, height, duration):
    title, credit = escape(args.title.strip()), escape(args.credit.strip())
    slug = args.slug
    return f'''<article class="card" id="{slug}" data-film-sha256="{digest}">
  <video controls playsinline preload="none" poster="./{slug}-poster.png" aria-label="{title}"><source src="./{slug}.mp4" type="video/mp4">你的浏览器不支持 HTML5 视频。</video>
  <div class="body">
    <h2>{title}</h2>
    <p>{credit}</p>
    <p>{width}×{height} · {duration:g} 秒</p>
    <div class="row"><a class="btn" href="./{slug}.mp4" download>下载成片</a><a class="btn" href="./{slug}-poster.png">海报</a></div>
  </div>
</article>
'''


def publish(args, git_dir):
    section = ROOT / "space" / args.platform
    page = section / "index.html"
    with tempfile.TemporaryDirectory(prefix="film-", dir=git_dir) as staging:
        staged_video = Path(staging) / f"{args.slug}.mp4"
        staged_poster = Path(staging) / f"{args.slug}-poster.png"
        shutil.copyfile(args.video, staged_video)
        shutil.copyfile(args.poster, staged_poster)
        digest = sha256(staged_video)
        for platform in PLATFORMS:
            for slug, existing in ARTICLE.findall((ROOT / "space" / platform / "index.html").read_text(encoding="utf-8")):
                if digest == existing:
                    return {"status": "duplicate", "existing": f"/space/{platform}/#{slug}", "changed": []}
                if platform == args.platform and slug == args.slug:
                    raise ValueError("该作品标识已被不同成片使用")
        html = page.read_text(encoding="utf-8")
        if html.count(LATEST) != 1:
            raise ValueError("栏目页缺少唯一的短片插入点")
        width, height, duration = verify_media(staged_video, staged_poster)
        new_html = html.replace(EMPTY, "", 1).replace(LATEST, LATEST + film_card(args, digest, width, height, duration), 1)
        staged_page = Path(staging) / "index.html"
        staged_page.write_text(new_html, encoding="utf-8", newline="\n")

        assets = [(source, section / source.name) for source in (staged_video, staged_poster)]
        # A retry can reuse identical files from an interrupted write. Previous media is immutable.
        for source, target in assets:
            if target.exists() and sha256(target) != sha256(source):
                raise ValueError(f"已有不同的媒体文件：{target.name}")
        for source, target in assets:
            if not target.exists():
                os.replace(source, target)
        os.replace(staged_page, page)
        return {"status": "added", "sha256": digest, "width": width, "height": height,
                "duration": duration, "changed": [item.relative_to(ROOT).as_posix()
                for item in (page, *(target for _, target in assets))]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--platform", required=True, choices=PLATFORMS)
    parser.add_argument("--slug", help="Stable identifier for the reviewed work")
    parser.add_argument("--title")
    parser.add_argument("--credit", help="Public credit, including the actual production tool and sound credit as applicable")
    parser.add_argument("--video", type=Path)
    parser.add_argument("--poster", type=Path)
    parser.add_argument("--approved", action="store_true", help="The caller reviewed picture, sound and credit")
    args = parser.parse_args()

    try:
        if args.video is None:
            result = {"status": "skipped", "reason": "该平台尚无可发布视频", "changed": []}
        else:
            if not args.approved:
                raise ValueError("成片尚未通过声画与署名审核")
            if not args.slug or len(args.slug) > 80 or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", args.slug):
                raise ValueError("作品标识必须是小写字母、数字和连字符，最长 80 字符")
            if not args.title or not args.title.strip() or not args.credit or not args.credit.strip():
                raise ValueError("缺少标题或公开署名")
            if args.video.suffix.lower() != ".mp4" or not args.video.is_file():
                raise ValueError("缺少可读取的 MP4 成片")
            if not args.poster or args.poster.suffix.lower() != ".png" or not args.poster.is_file():
                raise ValueError("缺少可读取的 PNG 海报")
            git_dir = Path(subprocess.check_output(
                ["git", "rev-parse", "--absolute-git-dir"], cwd=ROOT,
            ).decode("utf-8").strip())
            lock = git_dir / "platform-films.lock"
            try:
                lock.mkdir()
            except FileExistsError as error:
                raise ValueError("已有入库任务运行，或上次中断留下锁目录") from error
            try:
                result = publish(args, git_dir)
            finally:
                lock.rmdir()
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        print(json.dumps({"platform": args.platform, "status": "blocked", "reason": str(error)}))
        return 1

    print(json.dumps({"platform": args.platform, **result}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
