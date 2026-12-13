# ajangity.github.io

Source for my portfolio, **[ajangity.github.io](https://ajangity.github.io/)**: robotics, autonomy, and computer vision work by Arya Jangity (Robotics Engineering, UC Santa Cruz).

<p align="center">
  <img src="assets/img/particle-filter-demo.gif" alt="A cloud of particles starts scattered across a floor plan and converges on a moving walker" width="640">
  <br><sub>The home page runs this particle filter live in the browser: 500 particles, wall-crossing particles die, low-variance resampling.</sub>
</p>

## What's here

| Page | What it shows |
|---|---|
| [Home](https://ajangity.github.io/) | Live Monte Carlo localization demo and the autonomy stack I'm building toward |
| [Projects](https://ajangity.github.io/projects.html) | Indoor wayfinding for blind users (iOS), tactile map interaction analysis (CV) |
| [Experience](https://ajangity.github.io/experience.html) | BananaBots, UCSC Computer Vision Lab, AIEA Lab, FIRST Robotics |
| [Education](https://ajangity.github.io/education.html) | Coursework with hover details and prerequisite highlighting |
| [Resume](https://ajangity.github.io/resume.html) | Five versions: autonomy, computer vision, embedded, software, robotics infrastructure |

## Built with

Plain HTML, CSS, and JavaScript with `<canvas>` and SVG animations. No framework and no build step needed to host it: GitHub Pages serves the files as they are.

| Path | Contents |
|---|---|
| `index.html`, `projects.html`, `experience.html`, `education.html`, `about.html`, `resume.html` | Top-level pages |
| `work/`, `experience/` | Project and experience deep dives |
| `assets/js/pf.js` | Particle filter on a floor plan (propagation, wall checks, resampling, mean-shift estimate) |
| `assets/js/tactile.js` | Tactile map tracking illustration |
| `assets/css/site.css` | All styles |
