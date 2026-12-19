// Số tinh chỉnh. Logic đọc TUNE.x.value.
(function (root) {
  var T = {
    gravity:     { value: 9.8, min: 6, max: 14, step: 0.1 },    // trọng lực (m/s²)
    bounce:      { value: 0.62, min: 0.4, max: 0.8, step: 0.01 }, // độ nảy của bóng nhựa
    runSpeed:    { value: 5.0, min: 3, max: 8, step: 0.1 },     // tốc độ chạy người chơi (m/s)
    reach:       { value: 1.15, min: 0.7, max: 1.6, step: 0.05 }, // tầm với của vợt (m)
    swingWindow: { value: 0.34, min: 0.15, max: 0.6, step: 0.01 }, // nhấn sớm tối đa bao lâu trước khi bóng tới (s)
    driveSpeed:  { value: 11.5, min: 9, max: 18, step: 0.5 },     // tốc độ cú đánh thường (m/s)
    smashSpeed:  { value: 18, min: 12, max: 24, step: 0.5 },    // tốc độ đập (m/s)
    meterPeriod: { value: 1.4, min: 0.8, max: 3, step: 0.1 },   // chu kỳ thanh lực giao bóng (s)
    deadTime:    { value: 1.9, min: 0.8, max: 4, step: 0.1 }    // nghỉ sau mỗi điểm (s)
  };
  root.TUNE = T;
})(typeof window !== 'undefined' ? window : globalThis);
