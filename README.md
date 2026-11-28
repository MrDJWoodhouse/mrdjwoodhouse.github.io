# Plotwise

A lightweight, browser-based garden planner. Plans are drawn to scale and saved automatically in the current browser.

## Run and debug in VS Code

Press **F5** and choose **Plotwise: Open in Safari**. VS Code starts the web server and opens the planner in Safari.

Safari is not supported by VS Code's built-in browser debugger, so this profile opens the app without attaching a JavaScript debugger. Use Safari's Web Inspector for JavaScript debugging.

To run the web server without the debugger, use the VS Code terminal:

```sh
npm start
```

Then open <http://localhost:8000>.

The server script uses Python's built-in HTTP server; it does not install project dependencies.

## Using the planner

- Choose metric or imperial units. Start on the infinite grid by drawing the plot outline; click at least three corners and watch each edge's length and angle update as you move the cursor. Angles are measured counterclockwise from the horizontal axis. The finished outline defines the plot's dimensions.
- To draw a structure, click **Structure**, set a starting corner, click the end of its first edge, then click to set its perpendicular width. The live preview shows both dimensions and angles.
- Snapping is enabled by default on a 10 cm grid, with nearby boundary and item corners as snap targets. Toggle **Snap** in the canvas toolbar, or hold **Alt** while drawing or dragging to bypass it. Hold **Shift** while placing boundary corners or a structure's first edge to constrain its angle to 15° increments.
- Scroll over the canvas to zoom toward the pointer, or hold **Space** and drag to pan across the infinite grid. **Fit** recenters the plot and restores 100% zoom.
- Select any plot edge to edit its length and angle. The edited edge keeps its starting corner fixed; following corners move together to keep the rest of the boundary connected. Changes that make the boundary cross itself are rejected.
- Add garden beds, drag items into place, and edit their dimensions and position in the details panel.
- Use **Clear** to remove the plot and all placed items while keeping the plan name and units.
- Plans save automatically in this browser. Use **Export plan** to download an SVG or **Print** for a paper copy.
