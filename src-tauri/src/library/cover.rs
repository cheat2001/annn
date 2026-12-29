use std::io::Cursor;

use image::{ImageReader, Limits, codecs::jpeg::JpegEncoder};

use crate::error::Result;

const MAX_WIDTH: u32 = 480;
const MAX_HEIGHT: u32 = 720;

/// Re-encodes any supported image as a small JPEG. This keeps the library fast
/// and means the interface only ever shows images ANNN produced itself.
pub fn prepare(bytes: &[u8]) -> Result<Vec<u8>> {
    let mut reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format()?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(12_000);
    limits.max_image_height = Some(12_000);
    limits.max_alloc = Some(256 * 1024 * 1024);
    reader.limits(limits);

    let image = reader.decode()?;
    let image = if image.width() > MAX_WIDTH || image.height() > MAX_HEIGHT {
        image.thumbnail(MAX_WIDTH, MAX_HEIGHT)
    } else {
        image
    };
    let mut jpeg = Vec::new();
    JpegEncoder::new_with_quality(&mut jpeg, 85).encode_image(&image.to_rgb8())?;
    Ok(jpeg)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shrinks_large_images_and_keeps_their_shape() {
        let mut png = Cursor::new(Vec::new());
        image::RgbaImage::new(1000, 2000)
            .write_to(&mut png, image::ImageFormat::Png)
            .unwrap();
        let cover = image::load_from_memory(&prepare(png.get_ref()).unwrap()).unwrap();
        assert_eq!((cover.width(), cover.height()), (360, 720));
    }

    #[test]
    fn rejects_files_that_are_not_images() {
        assert!(prepare(b"<svg onload='alert(1)'/>").is_err());
    }
}
