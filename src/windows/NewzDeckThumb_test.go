package main

import (
	"bytes"
	"encoding/binary"
	"hash/crc32"
	"image"
	"image/jpeg"
	"image/png"
	"strings"
	"testing"
)

func TestSourceDimensions(t *testing.T) {
	for _, format := range []string{"png", "jpeg"} {
		var b bytes.Buffer
		src := image.NewGray(image.Rect(0, 0, 1, 1))
		var err error
		if format == "png" {
			err = png.Encode(&b, src)
		} else {
			err = jpeg.Encode(&b, src, nil)
		}
		if err != nil {
			t.Fatal(err)
		}
		r := bytes.NewReader(b.Bytes())
		if err := checkSourceDimensions(r); err != nil || r.Len() != b.Len() {
			t.Fatal("valid image not rewound", err)
		}
		for _, size := range [][2]int{{16385, 1}, {1, 16385}, {9000, 9000}} {
			body := append([]byte(nil), b.Bytes()...)
			if format == "png" {
				binary.BigEndian.PutUint32(body[16:], uint32(size[0]))
				binary.BigEndian.PutUint32(body[20:], uint32(size[1]))
				binary.BigEndian.PutUint32(body[29:], crc32.ChecksumIEEE(body[12:29]))
			} else {
				i := bytes.Index(body, []byte{0xff, 0xc0})
				if i < 0 {
					t.Fatal("missing JPEG SOF")
				}
				binary.BigEndian.PutUint16(body[i+5:], uint16(size[1]))
				binary.BigEndian.PutUint16(body[i+7:], uint16(size[0]))
			}
			if err := checkSourceDimensions(bytes.NewReader(body)); err == nil || !strings.Contains(err.Error(), "dimension limit") {
				t.Fatal(format, size, err)
			}
		}
	}
}
