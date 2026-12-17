using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class ScenePack {
  static byte[] Read(Bitmap b, out int stride) {
    var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
    stride = d.Stride;
    var buf = new byte[d.Stride * b.Height];
    Marshal.Copy(d.Scan0, buf, 0, buf.Length);
    b.UnlockBits(d);
    return buf;
  }
  static Bitmap To24(string path) {
    using (var src = new Bitmap(path)) {
      var b = new Bitmap(src.Width, src.Height, PixelFormat.Format24bppRgb);
      using (var g = Graphics.FromImage(b)) g.DrawImage(src, 0, 0, src.Width, src.Height);
      return b;
    }
  }

  // 기본 그림 위에 frame에서 바뀐 부분만 붙인 그림을 돌려준다. 바뀐 곳이 없으면 기본 그림 그대로.
  public static Bitmap Patch(string basePath, string framePath, out string info) {
    var b = To24(basePath);
    using (var f = To24(framePath)) {
      int w = b.Width, h = b.Height;
      if (f.Width != w || f.Height != h) { info = "size mismatch"; return b; }
      int sb, sf;
      var B = Read(b, out sb);
      var F = Read(f, out sf);
      int x0 = (int)(w * 0.25), x1 = (int)(w * 0.75), y0 = (int)(h * 0.05), y1 = (int)(h * 0.8);

      // 1) 어긋남 찾기: frame을 (dx,dy)만큼 옮겼을 때 가운데 영역이 가장 비슷한 곳
      int bestDx = 0, bestDy = 0; long best = long.MaxValue;
      for (int dy = -5; dy <= 5; dy++) for (int dx = -5; dx <= 5; dx++) {
        long s = 0;
        for (int y = y0; y < y1; y += 3) for (int x = x0; x < x1; x += 3) {
          int fx = x + dx, fy = y + dy;
          int i = y * sb + x * 3, j = fy * sf + fx * 3;
          s += Math.Abs(B[i] - F[j]) + Math.Abs(B[i + 1] - F[j + 1]) + Math.Abs(B[i + 2] - F[j + 2]);
        }
        if (s < best) { best = s; bestDx = dx; bestDy = dy; }
      }

      // 2) 맞춘 뒤 바뀐 정도를 칸(cell)별로 재고, 가장 크게 바뀐 칸에 이어진 덩어리(입 또는 두 눈)만 고른다.
      //    머리카락·옷 가장자리의 자잘한 차이는 덩어리가 작고 떨어져 있어 빠진다.
      int cs = Math.Max(8, w / 64);
      int gw = w / cs, gh = h / cs;
      var cell = new double[gw, gh];
      for (int gy = 0; gy < gh; gy++) for (int gx = 0; gx < gw; gx++) {
        double sum = 0; int n = 0;
        for (int y = gy * cs; y < (gy + 1) * cs; y += 2) for (int x = gx * cs; x < (gx + 1) * cs; x += 2) {
          int fx = x + bestDx, fy = y + bestDy;
          if (fx < 0 || fy < 0 || fx >= w || fy >= h) continue;
          int i = y * sb + x * 3, j = fy * sf + fx * 3;
          sum += (Math.Abs(B[i] - F[j]) + Math.Abs(B[i + 1] - F[j + 1]) + Math.Abs(B[i + 2] - F[j + 2])) / 3.0; n++;
        }
        cell[gx, gy] = n > 0 ? sum / n : 0;
      }
      int cx0 = (int)(gw * 0.25), cx1 = (int)(gw * 0.75), cy0 = (int)(gh * 0.05), cy1 = (int)(gh * 0.75);
      int mx = -1, my = -1; double mv = 0;
      for (int gy = cy0; gy < cy1; gy++) for (int gx = cx0; gx < cx1; gx++) if (cell[gx, gy] > mv) { mv = cell[gx, gy]; mx = gx; my = gy; }
      if (mx < 0 || mv < 20) { info = "no change"; return b; }
      double th = Math.Max(12, mv * 0.3);
      var hit = new bool[gw, gh];
      var comp = new int[gw, gh];
      int compId = 0;
      var boxes = new System.Collections.Generic.List<int[]>();
      for (int gy = cy0; gy < cy1; gy++) for (int gx = cx0; gx < cx1; gx++) hit[gx, gy] = cell[gx, gy] > th;
      for (int sy = cy0; sy < cy1; sy++) for (int sx = cx0; sx < cx1; sx++) {
        if (!hit[sx, sy] || comp[sx, sy] != 0) continue;
        compId++;
        int[] bx = { sx, sy, sx, sy, 0 };
        var q = new System.Collections.Generic.Queue<int>();
        q.Enqueue(sy * gw + sx); comp[sx, sy] = compId;
        while (q.Count > 0) {
          int k = q.Dequeue(); int px = k % gw, py = k / gw; bx[4]++;
          bx[0] = Math.Min(bx[0], px); bx[1] = Math.Min(bx[1], py); bx[2] = Math.Max(bx[2], px); bx[3] = Math.Max(bx[3], py);
          for (int oy = -1; oy <= 1; oy++) for (int ox = -1; ox <= 1; ox++) {
            int nx = px + ox, ny = py + oy;
            if (nx < cx0 || ny < cy0 || nx >= cx1 || ny >= cy1 || !hit[nx, ny] || comp[nx, ny] != 0) continue;
            comp[nx, ny] = compId; q.Enqueue(ny * gw + nx);
          }
        }
        boxes.Add(bx);
      }
      int[] main = boxes[comp[mx, my] - 1];
      int bx0 = main[0], by0 = main[1], bx1 = main[2], by1 = main[3];
      // 같은 높이에 있는 가까운 덩어리(다른 쪽 눈)도 함께
      foreach (var o in boxes) {
        if (o == main || o[4] < 2) continue;
        bool sameRow = o[1] <= main[3] + 1 && o[3] >= main[1] - 1;
        bool near = o[0] <= main[2] + 6 && o[2] >= main[0] - 6;
        if (sameRow && near) { bx0 = Math.Min(bx0, o[0]); by0 = Math.Min(by0, o[1]); bx1 = Math.Max(bx1, o[2]); by1 = Math.Max(by1, o[3]); }
      }
      int minX = bx0 * cs, minY = by0 * cs, maxX = (bx1 + 1) * cs - 1, maxY = (by1 + 1) * cs - 1;
      int pad = cs, feather = cs;
      minX = Math.Max(0, minX - pad); minY = Math.Max(0, minY - pad);
      maxX = Math.Min(w - 1, maxX + pad); maxY = Math.Min(h - 1, maxY + pad);

      // 3) 그 범위만 가장자리를 흐리게 섞어 붙인다
      for (int y = minY; y <= maxY; y++) for (int x = minX; x <= maxX; x++) {
        int fx = x + bestDx, fy = y + bestDy;
        if (fx < 0 || fy < 0 || fx >= w || fy >= h) continue;
        int edge = Math.Min(Math.Min(x - minX, maxX - x), Math.Min(y - minY, maxY - y));
        double a = Math.Min(1.0, edge / (double)feather);
        int i = y * sb + x * 3, j = fy * sf + fx * 3;
        for (int c = 0; c < 3; c++) B[i + c] = (byte)(B[i + c] * (1 - a) + F[j + c] * a);
      }
      var d = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format24bppRgb);
      Marshal.Copy(B, 0, d.Scan0, B.Length);
      b.UnlockBits(d);
      info = string.Format("offset {0},{1} box {2}x{3}", bestDx, bestDy, maxX - minX, maxY - minY);
      return b;
    }
  }

  public static void SaveJpeg(Bitmap src, string path, int width, long quality) {
    int height = (int)Math.Round(src.Height * (width / (double)src.Width));
    using (var dst = new Bitmap(width, height, PixelFormat.Format24bppRgb)) {
      using (var g = Graphics.FromImage(dst)) {
        g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
        g.DrawImage(src, 0, 0, width, height);
      }
      var codec = Array.Find(ImageCodecInfo.GetImageEncoders(), e => e.MimeType == "image/jpeg");
      var ep = new EncoderParameters(1);
      ep.Param[0] = new EncoderParameter(Encoder.Quality, quality);
      dst.Save(path, codec, ep);
    }
  }
}
