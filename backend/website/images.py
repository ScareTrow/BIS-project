"""Shrink ad photos once, on upload: phone pictures of several MB become a ~200 KB photo and a small preview."""
import io

from PIL import Image, ImageOps

FULL_SIDE = 1600      # enough for the gallery on any screen
THUMB_SIDE = 480      # feed cards and gallery strips
THUMB_PREFIX = 'thumb_'


def _jpeg(image, side, quality):
    copy = image.copy()
    copy.thumbnail((side, side), Image.LANCZOS)
    out = io.BytesIO()
    copy.save(out, 'JPEG', quality=quality, optimize=True, progressive=True)
    out.seek(0)
    return out


def optimize(stream):
    """Return (full, thumb) JPEG streams: rotated as shot, without EXIF (no GPS leaks), flattened on white."""
    stream.seek(0)
    with Image.open(stream) as source:
        image = ImageOps.exif_transpose(source)
        if image.mode in ('RGBA', 'LA', 'P'):
            image = image.convert('RGBA')
            background = Image.new('RGB', image.size, 'white')
            background.paste(image, mask=image.getchannel('A'))
            image = background
        else:
            image = image.convert('RGB')
        return _jpeg(image, FULL_SIDE, 82), _jpeg(image, THUMB_SIDE, 74)


def thumb_name(filename):
    return THUMB_PREFIX + filename
