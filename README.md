# Audio Visualiser

A no-build Web Audio visualiser. Open `index.html` in a browser, load a track or enable your microphone, and choose from multiple visualisers.

## Features
- Spectrum Bars
- Waveform (oscilloscope)
- Radial Bars
- Mirror Bars
- Particles (bass-reactive)

## Usage
1. Open `index.html` (double-click or serve with any static server).
2. Click “Select Audio” to load a local audio file, or “Use Microphone” to visualise ambient sound.
3. Press Play/Pause and switch between visualiser types.
4. Adjust Smoothing and Intensity to taste.

Notes:
- Microphone input is not routed to speakers to avoid feedback.
- For best results on iOS/Safari, start playback after an explicit user gesture (use the Play button).
