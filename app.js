(() => {
  "use strict";

  const STORAGE_KEY = "plotwise-plan-v1";
  const METERS_PER_FOOT = 0.3048;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const objectTextures = ["plain", "rows", "soil", "grass", "mulch", "gravel", "pavers", "decking"];
  const starterBoundary = [
    { x: 0.6, y: 0.7 },
    { x: 10.9, y: 0.5 },
    { x: 11.4, y: 3.6 },
    { x: 9.2, y: 7.35 },
    { x: 1.2, y: 7.05 },
    { x: 0.45, y: 3.4 },
  ];
  const defaultPlan = () => ({
    name: "My garden",
    units: "metric",
    width: 12,
    height: 8,
    snapEnabled: true,
    showMeasurements: true,
    boundary: [],
    objects: [],
    selectedId: null,
  });

  const elements = {
    unitSelect: document.querySelector("#unitSelect"),
    planName: document.querySelector("#planName"),
    canvasFrame: document.querySelector("#canvasFrame"),
    planSvg: document.querySelector("#planSvg"),
    inlineDimensionEditor: document.querySelector("#inlineDimensionEditor"),
    inlineEdgeLength: document.querySelector("#inlineEdgeLength"),
    inlineEdgeLengthUnit: document.querySelector("#inlineEdgeLengthUnit"),
    inlineEdgeAngle: document.querySelector("#inlineEdgeAngle"),
    applyDimensionEdit: document.querySelector("#applyDimensionEdit"),
    cancelDimensionEdit: document.querySelector("#cancelDimensionEdit"),
    canvasBackground: document.querySelector("#canvasBackground"),
    gardenLayer: document.querySelector("#gardenLayer"),
    objectsLayer: document.querySelector("#objectsLayer"),
    measurementLayer: document.querySelector("#measurementLayer"),
    tapeLayer: document.querySelector("#tapeLayer"),
    handlesLayer: document.querySelector("#handlesLayer"),
    draftLayer: document.querySelector("#draftLayer"),
    drawingHint: document.querySelector("#drawingHint"),
    drawingInstruction: document.querySelector("#drawingInstruction"),
    measurementReadout: document.querySelector("#measurementReadout"),
    finishShapeButton: document.querySelector("#finishShapeButton"),
    cancelDrawingButton: document.querySelector("#cancelDrawingButton"),
    addBedButton: document.querySelector("#addBedButton"),
    addStructureButton: document.querySelector("#addStructureButton"),
    measurementToggle: document.querySelector("#measurementToggle"),
    snapToggle: document.querySelector("#snapToggle"),
    snapStepLabel: document.querySelector("#snapStepLabel"),
    emptyCanvas: document.querySelector("#emptyCanvas"),
    detailTitle: document.querySelector("#detailTitle"),
    detailBadge: document.querySelector("#detailBadge"),
    emptyDetails: document.querySelector("#emptyDetails"),
    itemDetails: document.querySelector("#itemDetails"),
    edgeDetails: document.querySelector("#edgeDetails"),
    edgeLength: document.querySelector("#edgeLength"),
    edgeAngle: document.querySelector("#edgeAngle"),
    edgeEditError: document.querySelector("#edgeEditError"),
    itemName: document.querySelector("#itemName"),
    itemTexture: document.querySelector("#itemTexture"),
    objectEdgeDetails: document.querySelector("#objectEdgeDetails"),
    objectEdgeTitle: document.querySelector("#objectEdgeTitle"),
    objectEdgeLength: document.querySelector("#objectEdgeLength"),
    objectEdgeAngle: document.querySelector("#objectEdgeAngle"),
    objectEdgeError: document.querySelector("#objectEdgeError"),
    itemWidth: document.querySelector("#itemWidth"),
    itemHeight: document.querySelector("#itemHeight"),
    itemRotation: document.querySelector("#itemRotation"),
    itemX: document.querySelector("#itemX"),
    itemY: document.querySelector("#itemY"),
    positionNote: document.querySelector("#positionNote"),
    sidebarRight: document.querySelector(".sidebar-right"),
    summaryWidth: document.querySelector("#summaryWidth"),
    summaryHeight: document.querySelector("#summaryHeight"),
    summaryItems: document.querySelector("#summaryItems"),
    zoomValue: document.querySelector("#zoomValue"),
    coordinates: document.querySelector("#coordinates"),
    undoButton: document.querySelector("#undoButton"),
    redoButton: document.querySelector("#redoButton"),
    saveStatusText: document.querySelector("#saveStatusText"),
    saveStatusDot: document.querySelector("#saveStatusDot"),
    saveMessage: document.querySelector("#saveMessage"),
  };

  let state = loadPlan();
  let activeTool = "select";
  let boundaryDraft = [];
  let objectDraft = [];
  let measureDraft = [];
  let tapeMeasurement = null;
  let selectedBoundaryIndex = null;
  let selectedObjectEdgeIndex = null;
  let edgeEditError = "";
  let objectEdgeEditError = "";
  let drawingError = "";
  let cursorPoint = null;
  let dragState = null;
  let resizeState = null;
  let rotateState = null;
  let panState = null;
  let panX = 0;
  let panY = 0;
  let spacePressed = false;
  let suppressNextClick = false;
  let zoom = 1;
  let undoStack = [];
  let redoStack = [];
  let saveTimer;
  let inlineDimensionTarget = null;

  function isStarterBoundary(boundary, width, height) {
    return Array.isArray(boundary) &&
      boundary.length === starterBoundary.length &&
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      boundary.every((point, index) =>
        point &&
        Math.abs(point.x / width - starterBoundary[index].x / 12) < 0.000001 &&
        Math.abs(point.y / height - starterBoundary[index].y / 8) < 0.000001
      );
  }

  function loadPlan() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return defaultPlan();
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.objects)) {
        throw new Error("The saved plan has an invalid format.");
      }
      const savedBoundary = Array.isArray(parsed.boundary) ? parsed.boundary : defaultPlan().boundary;
      const hasValidBoundary = savedBoundary.every((point) =>
        point && Number.isFinite(point.x) && Number.isFinite(point.y)
      );
      if (!hasValidBoundary) setSaveStatus("Saved boundary was invalid and has been cleared", true);
      const boundary = hasValidBoundary ? savedBoundary : defaultPlan().boundary;
      return {
        ...defaultPlan(),
        ...parsed,
        boundary: isStarterBoundary(boundary, parsed.width, parsed.height) ? [] : boundary,
        objects: parsed.objects.filter(isValidObject),
        snapEnabled: parsed.snapEnabled !== false,
        showMeasurements: parsed.showMeasurements !== false,
      };
    } catch (error) {
      console.error("Could not load the saved Plotwise plan.", error);
      setSaveStatus("Could not load saved plan", true);
      return defaultPlan();
    }
  }

  function isValidObject(item) {
    return item && typeof item.id === "string" &&
      (item.kind === "bed" || item.kind === "structure") &&
      [item.x, item.y, item.width, item.height].every(Number.isFinite) &&
      (!("rotation" in item) || Number.isFinite(item.rotation)) &&
      (!("points" in item) || (Array.isArray(item.points) && item.points.length >= 3 &&
        item.points.every((point) => point && Number.isFinite(point.x) && Number.isFinite(point.y))));
  }

  function savePlan() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setSaveStatus("All changes saved");
    } catch (error) {
      console.error("Could not save the Plotwise plan.", error);
      setSaveStatus("Could not save plan", true);
    }
  }

  function setSaveStatus(message, failed = false) {
    elements.saveStatusText.textContent = message;
    elements.saveStatusDot.classList.toggle("save-failed", failed);
    elements.saveMessage.textContent = failed
      ? "Storage unavailable — export your plan to keep a copy."
      : "Plan saved in this browser";
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(savePlan, 120);
  }

  function snapshot() {
    pushSnapshot(JSON.stringify(state));
  }

  function pushSnapshot(serialized) {
    undoStack.push(serialized);
    if (undoStack.length > 40) undoStack.shift();
    redoStack = [];
    updateHistoryButtons();
  }

  function restoreSnapshot(serialized) {
    state = JSON.parse(serialized);
    render();
    scheduleSave();
  }

  function updateHistoryButtons() {
    elements.undoButton.disabled = undoStack.length === 0;
    elements.redoButton.disabled = redoStack.length === 0;
  }

  function metersToDisplay(value) {
    return state.units === "imperial" ? value / METERS_PER_FOOT : value;
  }

  function displayToMeters(value) {
    return state.units === "imperial" ? value * METERS_PER_FOOT : value;
  }

  function formatDistance(value) {
    const shown = metersToDisplay(value);
    return `${Number(shown.toFixed(1))} ${state.units === "imperial" ? "ft" : "m"}`;
  }

  function getSnapStep() {
    return 0.1;
  }

  function getSnapTargets(excludeId = null) {
    const targets = [...state.boundary, ...boundaryDraft, ...objectDraft, ...measureDraft];
    for (const item of state.objects) {
      if (item.id !== excludeId) targets.push(...getObjectCorners(item));
    }
    return targets;
  }

  function getItemWorldPoint(item, point) {
    const radians = (item.rotation || 0) * Math.PI / 180;
    return {
      x: item.x + Math.cos(radians) * point.x - Math.sin(radians) * point.y,
      y: item.y + Math.sin(radians) * point.x + Math.cos(radians) * point.y,
    };
  }

  function getItemLocalCorners(width, height) {
    return [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height },
    ];
  }

  function getObjectCorners(item) {
    const localCorners = item.points || getItemLocalCorners(item.width, item.height);
    return localCorners.map((point) => getItemWorldPoint(item, point));
  }

  function getObjectTexture(item) {
    if (objectTextures.includes(item.texture)) return item.texture;
    return item.kind === "bed" ? "rows" : "plain";
  }

  function getObjectTextureFill(item) {
    const texture = getObjectTexture(item);
    if (texture === "plain") return item.kind === "bed" ? "#e8ebd8" : "#e2ece9";
    return `url(#texture-${texture})`;
  }

  function getBoundaryBounds(points = state.boundary) {
    if (!points.length) return null;
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  }

  function getPolygonLabelPoint(points) {
    const bounds = getBoundaryBounds(points);
    const yValues = [...new Set(points.map((point) => point.y))].sort((a, b) => a - b);
    const samples = [(bounds.minY + bounds.maxY) / 2];
    for (let index = 1; index < yValues.length; index += 1) {
      samples.push((yValues[index - 1] + yValues[index]) / 2);
    }

    let bestPoint = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
    let widestInterval = 0;
    for (const y of samples) {
      const intersections = [];
      for (let index = 0; index < points.length; index += 1) {
        const start = points[index];
        const end = points[(index + 1) % points.length];
        if ((start.y > y) === (end.y > y)) continue;
        intersections.push(start.x + (y - start.y) * (end.x - start.x) / (end.y - start.y));
      }
      intersections.sort((a, b) => a - b);
      for (let index = 0; index + 1 < intersections.length; index += 2) {
        const width = intersections[index + 1] - intersections[index];
        if (width > widestInterval) {
          widestInterval = width;
          bestPoint = { x: (intersections[index] + intersections[index + 1]) / 2, y };
        }
      }
    }
    return bestPoint;
  }

  function normalizePlotCoordinates() {
    if (state.boundary.length < 3) return;
    const bounds = getBoundaryBounds();
    state.boundary = state.boundary.map((point) => ({
      x: point.x - bounds.minX,
      y: point.y - bounds.minY,
    }));
    state.objects.forEach((item) => {
      item.x -= bounds.minX;
      item.y -= bounds.minY;
    });
    state.width = Math.max(0.1, bounds.width);
    state.height = Math.max(0.1, bounds.height);
    panX = 0;
    panY = 0;
    zoom = 1;
  }

  function snapPoint(point, anchor, event = {}, excludeId = null) {
    let snapped = { ...point };
    const snapping = state.snapEnabled && !event.altKey;
    const step = getSnapStep();

    if (event.shiftKey && anchor) {
      const dx = snapped.x - anchor.x;
      const dy = snapped.y - anchor.y;
      const length = Math.hypot(dx, dy);
      if (length > 0) {
        const angle = Math.atan2(-dy, dx);
        const angleStep = Math.PI / 12;
        const constrainedAngle = Math.round(angle / angleStep) * angleStep;
        const constrainedLength = snapping ? Math.round(length / step) * step : length;
        snapped = {
          x: anchor.x + Math.cos(constrainedAngle) * constrainedLength,
          y: anchor.y - Math.sin(constrainedAngle) * constrainedLength,
        };
      }
    } else if (snapping) {
      snapped.x = Math.round(snapped.x / step) * step;
      snapped.y = Math.round(snapped.y / step) * step;
    }

    if (!snapping || event.shiftKey) return snapped;
    const tolerance = 0.16;
    let nearest = null;
    let nearestDistance = tolerance;
    for (const target of getSnapTargets(excludeId)) {
      const distance = Math.hypot(snapped.x - target.x, snapped.y - target.y);
      if (distance < nearestDistance) {
        nearest = target;
        nearestDistance = distance;
      }
    }
    return nearest ? { ...nearest } : snapped;
  }

  function snapMeasurementPoint(point, event = {}) {
    if (event.altKey) return point;
    let nearest = null;
    let nearestDistance = 14 / (getCanvasScreenScale() * 100);
    for (const target of getSnapTargets()) {
      const distance = Math.hypot(point.x - target.x, point.y - target.y);
      if (distance < nearestDistance) {
        nearest = target;
        nearestDistance = distance;
      }
    }
    return nearest
      ? { ...nearest }
      : snapPoint(point, measureDraft[0] || null, event);
  }

  function snapObjectPosition(point, item, event = {}) {
    if (!state.snapEnabled || event.altKey) return point;
    const step = getSnapStep();
    const snapped = {
      x: Math.round(point.x / step) * step,
      y: Math.round(point.y / step) * step,
    };
    const offsets = getObjectCorners({ ...item, x: 0, y: 0 });
    let nearest = null;
    let nearestDistance = 0.16;
    for (const target of getSnapTargets(item.id)) {
      for (const offset of offsets) {
        const candidate = { x: target.x - offset.x, y: target.y - offset.y };
        const distance = Math.hypot(candidate.x - snapped.x, candidate.y - snapped.y);
        if (distance < nearestDistance) {
          nearest = candidate;
          nearestDistance = distance;
        }
      }
    }
    return nearest || snapped;
  }

  function orientation(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  }

  function isOnSegment(a, b, point) {
    return point.x >= Math.min(a.x, b.x) - 0.000001 &&
      point.x <= Math.max(a.x, b.x) + 0.000001 &&
      point.y >= Math.min(a.y, b.y) - 0.000001 &&
      point.y <= Math.max(a.y, b.y) + 0.000001;
  }

  function segmentsIntersect(a, b, c, d) {
    const abC = orientation(a, b, c);
    const abD = orientation(a, b, d);
    const cdA = orientation(c, d, a);
    const cdB = orientation(c, d, b);
    if (((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) &&
      ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))) return true;
    return (Math.abs(abC) < 0.000001 && isOnSegment(a, b, c)) ||
      (Math.abs(abD) < 0.000001 && isOnSegment(a, b, d)) ||
      (Math.abs(cdA) < 0.000001 && isOnSegment(c, d, a)) ||
      (Math.abs(cdB) < 0.000001 && isOnSegment(c, d, b));
  }

  function isSimplePolygon(points) {
    let doubledArea = 0;
    for (let index = 0; index < points.length; index += 1) {
      const next = points[(index + 1) % points.length];
      doubledArea += points[index].x * next.y - next.x * points[index].y;
    }
    if (Math.abs(doubledArea) < 0.000001) return false;
    for (let first = 0; first < points.length; first += 1) {
      const firstNext = (first + 1) % points.length;
      for (let second = first + 1; second < points.length; second += 1) {
        const secondNext = (second + 1) % points.length;
        if (first === second || firstNext === second || secondNext === first) continue;
        if (segmentsIntersect(points[first], points[firstNext], points[second], points[secondNext])) return false;
      }
    }
    return true;
  }

  function updateBoundaryEdge() {
    const index = selectedBoundaryIndex;
    if (index === null || state.boundary.length < 3) return;
    const length = displayToMeters(Number(elements.edgeLength.value));
    const angle = Number(elements.edgeAngle.value);
    if (!Number.isFinite(length) || length < 0.1 || !Number.isFinite(angle)) {
      edgeEditError = "Enter a length of at least 0.1 m and a valid angle.";
      render();
      return;
    }

    const normalizedAngle = ((angle % 360) + 360) % 360;
    const radians = normalizedAngle * Math.PI / 180;
    const start = state.boundary[index];
    const endIndex = (index + 1) % state.boundary.length;
    const oldEnd = state.boundary[endIndex];
    const nextEnd = {
      x: start.x + Math.cos(radians) * length,
      y: start.y - Math.sin(radians) * length,
    };
    const delta = { x: nextEnd.x - oldEnd.x, y: nextEnd.y - oldEnd.y };
    const proposed = state.boundary.map((point) => ({ ...point }));
    const firstMovedIndex = index === state.boundary.length - 1 ? 0 : endIndex;
    const lastMovedIndex = index === state.boundary.length - 1 ? state.boundary.length - 2 : state.boundary.length - 1;
    for (let pointIndex = firstMovedIndex; pointIndex <= lastMovedIndex; pointIndex += 1) {
      proposed[pointIndex].x += delta.x;
      proposed[pointIndex].y += delta.y;
    }

    if (proposed.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
      edgeEditError = "That change is too large to represent.";
      render();
      return;
    }
    if (!isSimplePolygon(proposed)) {
      edgeEditError = "That change would make the boundary cross itself.";
      render();
      return;
    }

    const unchanged = proposed.every((point, pointIndex) =>
      Math.abs(point.x - state.boundary[pointIndex].x) < 0.000001 &&
      Math.abs(point.y - state.boundary[pointIndex].y) < 0.000001
    );
    if (unchanged) return;
    snapshot();
    state.boundary = proposed;
    normalizePlotCoordinates();
    edgeEditError = "";
    render();
    scheduleSave();
  }

  function updateSelectedObjectEdge() {
    const selected = state.objects.find((item) => item.id === state.selectedId);
    const index = selectedObjectEdgeIndex;
    if (!selected || index === null) return;
    const originalPoints = getObjectCorners(selected);
    if (index >= originalPoints.length) return;
    const length = displayToMeters(Number(elements.objectEdgeLength.value));
    const angle = Number(elements.objectEdgeAngle.value);
    if (!Number.isFinite(length) || length < 0.2 || !Number.isFinite(angle)) {
      objectEdgeEditError = "Enter a length of at least 0.2 m and a valid angle.";
      render();
      return;
    }

    const radians = (((angle % 360) + 360) % 360) * Math.PI / 180;
    const start = originalPoints[index];
    const endIndex = (index + 1) % originalPoints.length;
    const oldEnd = originalPoints[endIndex];
    const nextEnd = {
      x: start.x + Math.cos(radians) * length,
      y: start.y - Math.sin(radians) * length,
    };
    const delta = { x: nextEnd.x - oldEnd.x, y: nextEnd.y - oldEnd.y };
    const proposed = originalPoints.map((point) => ({ ...point }));
    const firstMovedIndex = index === originalPoints.length - 1 ? 0 : endIndex;
    const lastMovedIndex = index === originalPoints.length - 1 ? originalPoints.length - 2 : originalPoints.length - 1;
    for (let pointIndex = firstMovedIndex; pointIndex <= lastMovedIndex; pointIndex += 1) {
      proposed[pointIndex].x += delta.x;
      proposed[pointIndex].y += delta.y;
    }

    if (proposed.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
      objectEdgeEditError = "That change is too large to represent.";
      render();
      return;
    }
    if (proposed.some((point, pointIndex) =>
      Math.hypot(point.x - proposed[(pointIndex + 1) % proposed.length].x,
        point.y - proposed[(pointIndex + 1) % proposed.length].y) < 0.2
    )) {
      objectEdgeEditError = "Each shape edge must be at least 0.2 m.";
      render();
      return;
    }
    if (!isSimplePolygon(proposed)) {
      objectEdgeEditError = "That change would make the shape cross itself.";
      render();
      return;
    }

    const unchanged = proposed.every((point, pointIndex) =>
      Math.abs(point.x - originalPoints[pointIndex].x) < 0.000001 &&
      Math.abs(point.y - originalPoints[pointIndex].y) < 0.000001
    );
    if (unchanged) return;

    const rotation = (selected.rotation || 0) * Math.PI / 180;
    const localPoints = proposed.map((point) => {
      const dx = point.x - selected.x;
      const dy = point.y - selected.y;
      return {
        x: Math.cos(rotation) * dx + Math.sin(rotation) * dy,
        y: -Math.sin(rotation) * dx + Math.cos(rotation) * dy,
      };
    });
    const bounds = getBoundaryBounds(localPoints);
    if (bounds.width < 0.2 || bounds.height < 0.2) {
      objectEdgeEditError = "The shape must be at least 0.2 m wide and long.";
      render();
      return;
    }

    snapshot();
    selected.points = localPoints.map((point) => ({
      x: point.x - bounds.minX,
      y: point.y - bounds.minY,
    }));
    selected.x += Math.cos(rotation) * bounds.minX - Math.sin(rotation) * bounds.minY;
    selected.y += Math.sin(rotation) * bounds.minX + Math.cos(rotation) * bounds.minY;
    selected.width = bounds.width;
    selected.height = bounds.height;
    objectEdgeEditError = "";
    render();
    scheduleSave();
  }

  function selectDimensionTarget(label, focus = true) {
    const index = Number(label.getAttribute("data-dimension-index"));
    if (!Number.isInteger(index)) return;
    if (label.getAttribute("data-dimension-target") === "boundary") {
      if (index >= state.boundary.length) return;
      state.selectedId = null;
      selectedBoundaryIndex = index;
      selectedObjectEdgeIndex = null;
      edgeEditError = "";
      render();
      if (focus) elements.edgeLength.focus();
      return;
    }

    const item = state.objects.find((candidate) =>
      candidate.id === label.getAttribute("data-id")
    );
    if (!item || index >= (item.points?.length || 4)) return;
    state.selectedId = item.id;
    selectedBoundaryIndex = null;
    selectedObjectEdgeIndex = index;
    edgeEditError = "";
    objectEdgeEditError = "";
    render();
    if (focus) elements.objectEdgeLength.focus();
  }

  function closeInlineDimensionEditor() {
    inlineDimensionTarget = null;
    elements.inlineDimensionEditor.hidden = true;
    elements.inlineDimensionEditor.classList.remove("is-invalid");
  }

  function positionInlineDimensionEditor(labelRect) {
    const frameRect = elements.canvasFrame.getBoundingClientRect();
    const editorRect = elements.inlineDimensionEditor.getBoundingClientRect();
    const minX = editorRect.width / 2 + 5;
    const maxX = Math.max(minX, frameRect.width - editorRect.width / 2 - 5);
    const minY = editorRect.height / 2 + 5;
    const maxY = Math.max(minY, frameRect.height - editorRect.height / 2 - 5);
    const centerX = labelRect.left - frameRect.left + labelRect.width / 2;
    const centerY = labelRect.top - frameRect.top + labelRect.height / 2;
    elements.inlineDimensionEditor.style.left = `${Math.max(minX, Math.min(maxX, centerX))}px`;
    elements.inlineDimensionEditor.style.top = `${Math.max(minY, Math.min(maxY, centerY))}px`;
  }

  function findInlineDimensionLabel() {
    if (!inlineDimensionTarget) return null;
    return [...elements.measurementLayer.querySelectorAll("[data-dimension-target]")].find((label) =>
      label.getAttribute("data-dimension-target") === inlineDimensionTarget.kind &&
      Number(label.getAttribute("data-dimension-index")) === inlineDimensionTarget.index &&
      (inlineDimensionTarget.kind !== "object" || label.getAttribute("data-id") === inlineDimensionTarget.id)
    ) || null;
  }

  function syncInlineDimensionEditorPosition() {
    if (!inlineDimensionTarget || elements.inlineDimensionEditor.hidden) return;
    const label = findInlineDimensionLabel();
    if (!label) {
      closeInlineDimensionEditor();
      return;
    }
    positionInlineDimensionEditor(label.getBoundingClientRect());
  }

  function openInlineDimensionEditor(label) {
    closeInlineDimensionEditor();
    const target = {
      kind: label.getAttribute("data-dimension-target"),
      index: Number(label.getAttribute("data-dimension-index")),
      id: label.getAttribute("data-id"),
    };
    const labelRect = label.getBoundingClientRect();
    selectDimensionTarget(label, false);

    inlineDimensionTarget = target;
    const isBoundary = target.kind === "boundary";
    const minLength = isBoundary ? 0.1 : 0.2;
    const lengthField = isBoundary ? elements.edgeLength : elements.objectEdgeLength;
    const angleField = isBoundary ? elements.edgeAngle : elements.objectEdgeAngle;
    elements.inlineEdgeLength.value = lengthField.value;
    elements.inlineEdgeAngle.value = angleField.value;
    elements.inlineEdgeLength.min = String(Number(metersToDisplay(minLength).toFixed(2)));
    elements.inlineEdgeLengthUnit.textContent = state.units === "imperial" ? "ft" : "m";
    elements.inlineDimensionEditor.hidden = false;
    positionInlineDimensionEditor(labelRect);
    elements.inlineDimensionEditor.classList.remove("is-invalid");
    elements.inlineEdgeLength.focus();
    elements.inlineEdgeLength.select();
  }

  function commitInlineDimensionEdit() {
    if (!inlineDimensionTarget) return;
    const isBoundary = inlineDimensionTarget.kind === "boundary";
    const lengthField = isBoundary ? elements.edgeLength : elements.objectEdgeLength;
    const angleField = isBoundary ? elements.edgeAngle : elements.objectEdgeAngle;
    lengthField.value = elements.inlineEdgeLength.value;
    angleField.value = elements.inlineEdgeAngle.value;
    if (isBoundary) updateBoundaryEdge();
    else updateSelectedObjectEdge();

    const error = isBoundary ? edgeEditError : objectEdgeEditError;
    if (error) {
      elements.inlineDimensionEditor.classList.add("is-invalid");
      elements.inlineEdgeLength.focus();
      elements.inlineEdgeLength.select();
      return;
    }
    closeInlineDimensionEditor();
  }

  function getSvgPoint(event) {
    const point = elements.planSvg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(elements.planSvg.getScreenCTM().inverse());
  }

  function svgElement(tag, attributes = {}) {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  function preciseDistance(value) {
    const shown = metersToDisplay(value);
    return `${Number(shown.toFixed(2))} ${state.units === "imperial" ? "ft" : "m"}`;
  }

  function segmentMeasurement(start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const rawAngle = (Math.atan2(-dy, dx) * 180 / Math.PI + 360) % 360;
    const angle = Number(rawAngle.toFixed(1)) % 360;
    return {
      length: Math.hypot(dx, dy),
      angle,
      text: `${preciseDistance(Math.hypot(dx, dy))} · ${angle.toFixed(1)}°`,
    };
  }

  function getCanvasScreenScale() {
    const bounds = elements.planSvg.getBoundingClientRect();
    const viewBox = elements.planSvg.viewBox.baseVal;
    if (bounds.width === 0 || bounds.height === 0 || viewBox.width === 0 || viewBox.height === 0) return 1;
    return Math.max(0.01, Math.min(bounds.width / viewBox.width, bounds.height / viewBox.height));
  }

  function createMeasurementLabel(start, end, scale, live = false, target = null) {
    const measurement = segmentMeasurement(start, end);
    if (measurement.length < 0.01) return null;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const normalLength = measurement.length;
    const screenScale = getCanvasScreenScale();
    const offset = (live ? 20 : 16) / (screenScale * scale);
    const center = {
      x: (start.x + end.x) / 2 - dy / normalLength * offset,
      y: (start.y + end.y) / 2 + dx / normalLength * offset,
    };
    const labelWidth = Math.max(70, measurement.text.length * 6.4 + 14) / screenScale;
    const attributes = {
      class: `measurement-label${live ? " is-live" : ""}${target ? " is-editable" : ""}`,
      transform: `translate(${center.x * scale} ${center.y * scale})`,
    };
    if (target) {
      attributes["data-dimension-target"] = target.kind;
      attributes["data-dimension-index"] = target.index;
      if (target.id) attributes["data-id"] = target.id;
      attributes.role = "button";
      attributes.tabindex = "0";
      attributes["aria-label"] = `Edit edge ${target.index + 1}: ${measurement.text}`;
      attributes.title = "In Select mode, click to edit here; Enter or ✓ applies, Escape or × cancels";
    }
    const label = svgElement("g", attributes);
    label.append(svgElement("rect", {
      x: -labelWidth / 2,
      y: -11 / screenScale,
      width: labelWidth,
      height: 22 / screenScale,
      rx: 5 / screenScale,
    }));
    const text = svgElement("text", { x: 0, y: 0 });
    text.style.fontSize = `${12 / screenScale}px`;
    text.textContent = measurement.text;
    label.append(text);
    if (target) {
      label.addEventListener("pointerdown", (event) => {
        if (activeTool === "select") event.stopPropagation();
      });
      label.addEventListener("click", (event) => {
        if (activeTool !== "select") return;
        event.preventDefault();
        event.stopPropagation();
        openInlineDimensionEditor(label);
      });
    }
    return label;
  }

  function appendMeasurements(points, scale, target = null) {
    for (let index = 0; index < points.length; index += 1) {
      const label = createMeasurementLabel(
        points[index],
        points[(index + 1) % points.length],
        scale,
        false,
        target ? { ...target, index } : null,
      );
      if (label) elements.measurementLayer.append(label);
    }
  }

  function appendDraftSegment(start, end, scale, live = false, closing = false) {
    const measurement = segmentMeasurement(start, end);
    if (measurement.length < 0.01) return;
    elements.draftLayer.append(svgElement("line", {
      x1: start.x * scale,
      y1: start.y * scale,
      x2: end.x * scale,
      y2: end.y * scale,
      class: closing ? "draft-close-line" : "draft-line",
    }));
    if (state.showMeasurements) {
      const label = createMeasurementLabel(start, end, scale, live);
      if (label) elements.draftLayer.append(label);
    }
  }

  function renderDrawingDraft(scale) {
    if (activeTool === "select") return;
    if (activeTool === "measure") {
      if (measureDraft.length && cursorPoint) {
        appendDraftSegment(measureDraft[0], cursorPoint, scale, true);
      }
      return;
    }
    const points = activeTool === "boundary" ? boundaryDraft : objectDraft;
    if (!points.length) return;

    if (activeTool !== "boundary" && points.length >= 2 && cursorPoint) {
      elements.draftLayer.append(svgElement("polygon", {
        points: [...points, cursorPoint].map((point) => `${point.x * scale},${point.y * scale}`).join(" "),
        class: `shape-preview ${activeTool}`,
      }));
    }
    for (let index = 1; index < points.length; index += 1) {
      appendDraftSegment(points[index - 1], points[index], scale);
    }
    if (points.length >= 3) {
      appendDraftSegment(points[points.length - 1], points[0], scale, false, true);
    }
    if (cursorPoint) {
      appendDraftSegment(points[points.length - 1], cursorPoint, scale, true);
    }
    for (const point of points) {
      elements.draftLayer.append(svgElement("circle", {
        cx: point.x * scale,
        cy: point.y * scale,
        r: 5,
        class: "draft-vertex",
      }));
    }
  }

  function renderTransformHandles(item, scale) {
    const group = svgElement("g", {
      class: "transform-handles",
      "data-id": item.id,
    });
    const screenScale = getCanvasScreenScale();
    const corners = getItemLocalCorners(item.width, item.height);
    corners.forEach((corner, index) => {
      const point = getItemWorldPoint(item, corner);
      group.append(svgElement("circle", {
        cx: point.x * scale,
        cy: point.y * scale,
        r: 5 / screenScale,
        class: `resize-handle resize-handle-${index}`,
        "data-resize-handle": index,
      }));
    });

    const topCenter = getItemWorldPoint(item, { x: item.width / 2, y: 0 });
    const rotatePoint = getItemWorldPoint(item, {
      x: item.width / 2,
      y: -20 / (screenScale * scale),
    });
    group.append(svgElement("line", {
      x1: topCenter.x * scale,
      y1: topCenter.y * scale,
      x2: rotatePoint.x * scale,
      y2: rotatePoint.y * scale,
      class: "rotate-connector",
    }));
    group.append(svgElement("circle", {
      cx: rotatePoint.x * scale,
      cy: rotatePoint.y * scale,
      r: 6 / screenScale,
      class: "rotation-handle",
      "data-rotate-handle": "",
    }));
    elements.handlesLayer.append(group);
  }

  function renderTapeMeasurement(scale) {
    if (!tapeMeasurement) return;
    elements.tapeLayer.append(svgElement("line", {
      x1: tapeMeasurement.start.x * scale,
      y1: tapeMeasurement.start.y * scale,
      x2: tapeMeasurement.end.x * scale,
      y2: tapeMeasurement.end.y * scale,
      class: "tape-line",
    }));
    if (state.showMeasurements) {
      const label = createMeasurementLabel(tapeMeasurement.start, tapeMeasurement.end, scale, true);
      if (label) elements.tapeLayer.append(label);
    }
  }

  function render() {
    const scale = 100;
    updateViewBox();
    elements.canvasBackground.setAttribute("fill", "url(#majorGrid)");
    elements.gardenLayer.replaceChildren();
    elements.objectsLayer.replaceChildren();
    elements.measurementLayer.replaceChildren();
    elements.tapeLayer.replaceChildren();
    elements.handlesLayer.replaceChildren();
    elements.draftLayer.replaceChildren();

    if (state.boundary.length >= 3) {
      const polygonPoints = state.boundary.map((point) => `${point.x * scale},${point.y * scale}`).join(" ");
      elements.gardenLayer.append(svgElement("polygon", {
        points: polygonPoints,
        class: "garden-fill",
      }));
      state.boundary.forEach((start, index) => {
        const end = state.boundary[(index + 1) % state.boundary.length];
        const edge = svgElement("g", {
          class: `boundary-edge${selectedBoundaryIndex === index ? " selected" : ""}`,
          "data-edge-index": index,
        });
        edge.append(svgElement("line", {
          x1: start.x * scale,
          y1: start.y * scale,
          x2: end.x * scale,
          y2: end.y * scale,
          class: "boundary-edge-hit",
        }));
        edge.append(svgElement("line", {
          x1: start.x * scale,
          y1: start.y * scale,
          x2: end.x * scale,
          y2: end.y * scale,
          class: "boundary-edge-line",
        }));
        elements.gardenLayer.append(edge);
      });
    }

    for (const item of state.objects) {
      const group = svgElement("g", {
        class: `object-group ${item.kind}${item.id === state.selectedId ? " selected" : ""}`,
        "data-id": item.id,
      });
      const x = item.x * scale;
      const y = item.y * scale;
      const width = item.width * scale;
      const height = item.height * scale;
      const rotation = item.rotation || 0;
      const customPoints = Array.isArray(item.points);
      const radians = rotation * Math.PI / 180;
      const centerX = x + Math.cos(radians) * width / 2 - Math.sin(radians) * height / 2;
      const centerY = y + Math.sin(radians) * width / 2 + Math.cos(radians) * height / 2;
      const transform = `translate(${centerX} ${centerY}) rotate(${rotation}) translate(${-width / 2} ${-height / 2})`;
      group.setAttribute("transform", transform);
      const shapePoints = customPoints
        ? item.points.map((point) => `${point.x * scale},${point.y * scale}`).join(" ")
        : "";
      const shape = customPoints
        ? svgElement("polygon", { points: shapePoints, class: "object-shape" })
        : svgElement("rect", {
          x: 0,
          y: 0,
          width,
          height,
          rx: item.kind === "bed" ? 5 : 2,
          class: "object-shape",
        });
      shape.style.fill = getObjectTextureFill(item);
      group.append(shape);

      if (item.kind === "structure" && !customPoints) {
        group.append(svgElement("path", {
          d: `M${width * 0.12} ${height * 0.37} L${width / 2} ${height * 0.14} L${width * 0.88} ${height * 0.37} M${width * 0.2} ${height * 0.34} V${height * 0.49} H${width * 0.8} V${height * 0.34}`,
          fill: "none",
          stroke: "#9bb0a8",
          "stroke-width": 2,
          "vector-effect": "non-scaling-stroke",
          "pointer-events": "none",
        }));
      }

      if (item.id === state.selectedId) {
        group.append(customPoints
          ? svgElement("polygon", { points: shapePoints, class: "selection-outline" })
          : svgElement("rect", {
            x: -4,
            y: -4,
            width: width + 8,
            height: height + 8,
            rx: 6,
            class: "selection-outline",
          }));
      }

      const labelPoint = customPoints
        ? getPolygonLabelPoint(item.points)
        : { x: item.width / 2, y: item.height / 2 + (item.kind === "structure" ? item.height * 0.12 : 0) };
      const label = svgElement("text", {
        x: labelPoint.x * scale,
        y: labelPoint.y * scale,
        class: "object-label",
      });
      label.style.fontSize = `${12 / getCanvasScreenScale()}px`;
      label.textContent = item.name;
      group.append(label);
      elements.objectsLayer.append(group);
    }

    if (state.showMeasurements) {
      if (state.boundary.length >= 3) {
        appendMeasurements(state.boundary, scale, { kind: "boundary" });
      }
      for (const item of state.objects) {
        appendMeasurements(getObjectCorners(item), scale, { kind: "object", id: item.id });
      }
    }

    const selected = state.objects.find((item) => item.id === state.selectedId);
    if (selected && activeTool === "select") renderTransformHandles(selected, scale);
    renderTapeMeasurement(scale);
    renderDrawingDraft(scale);
    elements.emptyCanvas.hidden = state.boundary.length > 0 ||
      state.objects.length > 0 ||
      activeTool !== "select";
    syncControls();
    syncInlineDimensionEditorPosition();
  }

  function syncControls() {
    const selected = state.objects.find((item) => item.id === state.selectedId);
    const selectedEdge = selectedBoundaryIndex === null ? null : state.boundary[selectedBoundaryIndex];
    const plotBounds = state.boundary.length >= 3 ? getBoundaryBounds() : null;
    elements.sidebarRight.classList.toggle("has-selection", Boolean(selected || selectedEdge));
    const unit = state.units === "imperial" ? "ft" : "m";
    elements.unitSelect.value = state.units;
    elements.planName.value = state.name;
    document.querySelectorAll(".unit-label, .item-unit").forEach((label) => {
      label.textContent = `(${unit})`;
    });
    document.querySelectorAll(".input-unit:not(.angle-unit)").forEach((label) => {
      label.textContent = unit;
    });
    elements.summaryWidth.textContent = plotBounds ? formatDistance(plotBounds.width) : "Not drawn";
    elements.summaryHeight.textContent = plotBounds ? formatDistance(plotBounds.height) : "Not drawn";
    elements.summaryItems.textContent = String(state.objects.length);
    elements.addBedButton.disabled = !plotBounds;
    elements.addStructureButton.disabled = !plotBounds;
    elements.addBedButton.title = plotBounds ? "Add a garden bed" : "Draw the plot outline first";
    elements.addStructureButton.title = plotBounds ? "Add a structure" : "Draw the plot outline first";
    elements.emptyDetails.hidden = Boolean(selected || selectedEdge);
    elements.itemDetails.hidden = !selected;
    elements.edgeDetails.hidden = !selectedEdge;
    const selectedObjectEdge = selected && selectedObjectEdgeIndex !== null &&
      selectedObjectEdgeIndex < (selected.points?.length || 4)
      ? selectedObjectEdgeIndex
      : null;
    elements.objectEdgeDetails.hidden = selectedObjectEdge === null;
    if (selected) {
      elements.detailTitle.textContent = selected.name;
      elements.detailBadge.textContent = selected.kind === "bed" ? "GARDEN BED" : "STRUCTURE";
      elements.itemName.value = selected.name;
      elements.itemTexture.value = getObjectTexture(selected);
      elements.itemWidth.value = Number(metersToDisplay(selected.width).toFixed(1));
      elements.itemHeight.value = Number(metersToDisplay(selected.height).toFixed(1));
      elements.itemX.value = Number(metersToDisplay(selected.x).toFixed(1));
      elements.itemY.value = Number(metersToDisplay(selected.y).toFixed(1));
      elements.itemRotation.value = Number((selected.rotation || 0).toFixed(1));
      if (selectedObjectEdge !== null) {
        const points = getObjectCorners(selected);
        const end = points[(selectedObjectEdge + 1) % points.length];
        const measurement = segmentMeasurement(points[selectedObjectEdge], end);
        elements.objectEdgeTitle.textContent = `Edit edge ${selectedObjectEdge + 1}`;
        elements.objectEdgeLength.value = Number(metersToDisplay(measurement.length).toFixed(2));
        elements.objectEdgeAngle.value = measurement.angle.toFixed(1);
        elements.objectEdgeError.textContent = objectEdgeEditError;
        elements.objectEdgeError.hidden = !objectEdgeEditError;
      }
      elements.positionNote.textContent = selected.rotation
        ? "Position refers to the top-left corner in the item's rotated frame."
        : "Measured from the top-left corner of your plot.";
    } else if (selectedEdge) {
      const end = state.boundary[(selectedBoundaryIndex + 1) % state.boundary.length];
      const measurement = segmentMeasurement(selectedEdge, end);
      elements.detailTitle.textContent = `Boundary edge ${selectedBoundaryIndex + 1}`;
      elements.detailBadge.textContent = "BOUNDARY";
      elements.edgeLength.value = Number(metersToDisplay(measurement.length).toFixed(2));
      elements.edgeAngle.value = measurement.angle.toFixed(1);
      elements.edgeEditError.textContent = edgeEditError;
      elements.edgeEditError.hidden = !edgeEditError;
    } else {
      elements.detailTitle.textContent = "Your plot";
      elements.detailBadge.textContent = "PLAN";
    }
    elements.snapToggle.classList.toggle("is-active", state.snapEnabled);
    elements.snapToggle.setAttribute("aria-pressed", String(state.snapEnabled));
    elements.snapStepLabel.textContent = state.units === "imperial" ? "4 in" : "10 cm";
    elements.snapToggle.title = `Snap to a ${state.units === "imperial" ? "4 inch" : "10 cm"} grid and nearby plan corners; hold Alt to bypass`;
    elements.measurementToggle.classList.toggle("is-active", state.showMeasurements);
    elements.measurementToggle.setAttribute("aria-pressed", String(state.showMeasurements));
    elements.measurementToggle.title = `${state.showMeasurements ? "Hide" : "Show"} measurement labels`;
    const drawing = activeTool !== "select";
    const shapeDrawing = activeTool === "boundary" || activeTool === "bed" || activeTool === "structure";
    const draftPoints = activeTool === "boundary" ? boundaryDraft : objectDraft;
    elements.drawingHint.hidden = !drawing;
    elements.finishShapeButton.hidden = !shapeDrawing;
    elements.finishShapeButton.disabled = draftPoints.length < 3;
    elements.finishShapeButton.textContent = activeTool === "boundary" ? "Finish plot" : "Finish shape";
    elements.cancelDrawingButton.textContent = activeTool === "measure" && tapeMeasurement ? "Clear" : "Cancel";
    elements.drawingInstruction.textContent = activeTool === "measure"
      ? measureDraft.length ? "Click the second point to measure distance" : "Click two points to measure distance"
      : activeTool === "boundary"
        ? "Click each plot corner; sides can differ in length. Click the first corner to close"
        : `Click each ${activeTool === "bed" ? "garden bed" : "structure"} corner; sides can differ in length. Click the first corner to close`;
    const measurement = getLiveMeasurementText();
    elements.measurementReadout.hidden = !drawingError && (!state.showMeasurements || !measurement);
    elements.measurementReadout.textContent = drawingError || (state.showMeasurements ? measurement : "");
    elements.addBedButton.classList.toggle("is-drawing", activeTool === "bed");
    elements.addBedButton.setAttribute("aria-pressed", String(activeTool === "bed"));
    elements.addStructureButton.classList.toggle("is-drawing", activeTool === "structure");
    elements.addStructureButton.setAttribute("aria-pressed", String(activeTool === "structure"));
    elements.zoomValue.textContent = `${Math.round(zoom * 100)}%`;
  }

  function getLiveMeasurementText() {
    if (activeTool === "select" || !cursorPoint) return "";
    if (activeTool === "measure" && measureDraft.length) {
      const measurement = segmentMeasurement(measureDraft[0], cursorPoint);
      return measurement.length >= 0.01 ? `Distance ${measurement.text}` : "";
    }
    const points = activeTool === "boundary" ? boundaryDraft : objectDraft;
    if (!points.length) return "";
    const measurement = segmentMeasurement(points[points.length - 1], cursorPoint);
    return measurement.length >= 0.01 ? `Edge ${measurement.text}` : "";
  }

  function setTool(tool) {
    if (tool !== "select") closeInlineDimensionEditor();
    activeTool = tool;
    boundaryDraft = [];
    objectDraft = [];
    measureDraft = [];
    selectedObjectEdgeIndex = null;
    objectEdgeEditError = "";
    edgeEditError = "";
    drawingError = "";
    if (tool !== "select") {
      state.selectedId = null;
      selectedBoundaryIndex = null;
    }
    if (tool !== "select") selectedObjectEdgeIndex = null;
    cursorPoint = null;
    document.querySelectorAll(".tool-button").forEach((button) => {
      const active = button.dataset.tool === tool;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    updateCanvasCursor();
    render();
  }

  function addObject(kind) {
    if (state.boundary.length < 3) return;
    setTool(kind);
  }

  function finishDrawing() {
    if (activeTool === "boundary") {
      if (boundaryDraft.length < 3) return;
      snapshot();
      state.boundary = boundaryDraft.map((point) => ({ ...point }));
      boundaryDraft = [];
      normalizePlotCoordinates();
      setTool("select");
      scheduleSave();
      return;
    }

    if ((activeTool !== "bed" && activeTool !== "structure") || objectDraft.length < 3) return;
    if (!isSimplePolygon(objectDraft)) {
      drawingError = "Shape edges must not cross.";
      render();
      return;
    }
    if (objectDraft.some((point, index) =>
      Math.hypot(point.x - objectDraft[(index + 1) % objectDraft.length].x,
        point.y - objectDraft[(index + 1) % objectDraft.length].y) < 0.2
    )) {
      drawingError = "Each edge must be at least 0.2 m.";
      render();
      return;
    }

    const bounds = getBoundaryBounds(objectDraft);
    if (bounds.width < 0.2 || bounds.height < 0.2) {
      drawingError = "The shape must be at least 0.2 m wide and long.";
      render();
      return;
    }
    const kind = activeTool;
    const count = state.objects.filter((item) => item.kind === kind).length;
    const baseName = kind === "bed" ? "Garden bed" : "Structure";
    const name = count === 0 ? baseName : `${baseName} ${count + 1}`;
    snapshot();
    state.objects.push({
      id: `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind,
      name,
      x: bounds.minX,
      y: bounds.minY,
      width: bounds.width,
      height: bounds.height,
      rotation: 0,
      points: objectDraft.map((point) => ({
        x: point.x - bounds.minX,
        y: point.y - bounds.minY,
      })),
    });
    state.selectedId = state.objects[state.objects.length - 1].id;
    selectedObjectEdgeIndex = null;
    objectDraft = [];
    setTool("select");
    scheduleSave();
  }

  function handleDrawingClick(event) {
    if (activeTool === "select") return;
    const svgPoint = getSvgPoint(event);
    const rawPoint = { x: svgPoint.x / 100, y: svgPoint.y / 100 };
    if (activeTool === "measure") {
      const point = snapMeasurementPoint(rawPoint, event);
      drawingError = "";
      if (!measureDraft.length) {
        tapeMeasurement = null;
        measureDraft = [point];
        cursorPoint = point;
      } else {
        if (Math.hypot(point.x - measureDraft[0].x, point.y - measureDraft[0].y) < 0.01) return;
        tapeMeasurement = { start: measureDraft[0], end: point };
        measureDraft = [];
        cursorPoint = null;
      }
      render();
      return;
    }

    const points = activeTool === "boundary" ? boundaryDraft : objectDraft;
    const previous = points[points.length - 1] || null;
    const point = snapPoint(rawPoint, previous, event);
    cursorPoint = point;
    drawingError = "";
    if (points.length >= 3 && Math.hypot(point.x - points[0].x, point.y - points[0].y) < 0.001) {
      finishDrawing();
      return;
    }
    if (previous && Math.hypot(point.x - previous.x, point.y - previous.y) < 0.01) return;
    points.push(point);
    render();
  }

  function clearPlan() {
    const hasPlanContent = state.boundary.length > 0 || state.objects.length > 0;
    const hasDraft = activeTool !== "select" || boundaryDraft.length > 0 ||
      objectDraft.length > 0 || measureDraft.length > 0 || Boolean(tapeMeasurement);
    if (!hasPlanContent && !hasDraft) return;
    if (hasPlanContent &&
      !window.confirm("Clear the plot boundary and all placed items? Your plan name and units will stay.")) return;
    if (hasPlanContent) snapshot();
    state.boundary = [];
    state.objects = [];
    state.width = 12;
    state.height = 8;
    state.selectedId = null;
    selectedBoundaryIndex = null;
    selectedObjectEdgeIndex = null;
    edgeEditError = "";
    drawingError = "";
    boundaryDraft = [];
    objectDraft = [];
    measureDraft = [];
    tapeMeasurement = null;
    cursorPoint = null;
    panX = 0;
    panY = 0;
    zoom = 1;
    setTool("select");
    scheduleSave();
  }

  function updateSelected(key, value, convert = false) {
    const selected = state.objects.find((item) => item.id === state.selectedId);
    if (!selected) return;
    const number = Number(value);
    if (!Number.isFinite(number)) return;
    const next = convert ? displayToMeters(number) : number;
    if (selected[key] === next) return;
    if (selected.points && (key === "width" || key === "height") &&
      (next <= 0 || selected[key] <= 0)) return;
    snapshot();
    if (selected.points && (key === "width" || key === "height")) {
      const factor = next / selected[key];
      selected.points = selected.points.map((point) => key === "width"
        ? { x: point.x * factor, y: point.y }
        : { x: point.x, y: point.y * factor });
    }
    if (key === "rotation") {
      const center = getItemWorldPoint(selected, { x: selected.width / 2, y: selected.height / 2 });
      const radians = next * Math.PI / 180;
      selected.x = center.x - Math.cos(radians) * selected.width / 2 +
        Math.sin(radians) * selected.height / 2;
      selected.y = center.y - Math.sin(radians) * selected.width / 2 -
        Math.cos(radians) * selected.height / 2;
    }
    selected[key] = next;
    render();
    scheduleSave();
  }

  function updateSelectedTexture(texture) {
    const selected = state.objects.find((item) => item.id === state.selectedId);
    if (!selected || !objectTextures.includes(texture) || getObjectTexture(selected) === texture) return;
    snapshot();
    selected.texture = texture;
    render();
    scheduleSave();
  }

  function updateResize(point) {
    const selected = state.objects.find((item) => item.id === resizeState.id);
    if (!selected) return;
    const original = resizeState.original;
    const dx = point.x - resizeState.anchor.x;
    const dy = point.y - resizeState.anchor.y;
    const radians = (original.rotation || 0) * Math.PI / 180;
    const localX = Math.cos(radians) * dx + Math.sin(radians) * dy;
    const localY = -Math.sin(radians) * dx + Math.cos(radians) * dy;
    const handle = resizeState.handle;
    const width = Math.max(0.2, localX * (handle === 0 || handle === 3 ? -1 : 1));
    const height = Math.max(0.2, localY * (handle === 0 || handle === 1 ? -1 : 1));
    const points = original.points?.map((vertex) => ({
      x: vertex.x * width / original.width,
      y: vertex.y * height / original.height,
    }));
    const resized = { ...original, x: 0, y: 0, width, height, points };
    const anchorLocal = getItemLocalCorners(width, height)[(handle + 2) % 4];
    const anchorOffset = getItemWorldPoint(resized, anchorLocal);
    selected.width = width;
    selected.height = height;
    selected.x = resizeState.anchor.x - anchorOffset.x;
    selected.y = resizeState.anchor.y - anchorOffset.y;
    if (points) selected.points = points;
  }

  function updateRotation(point, event) {
    const selected = state.objects.find((item) => item.id === rotateState.id);
    if (!selected) return;
    const angle = Math.atan2(point.y - rotateState.center.y, point.x - rotateState.center.x);
    let delta = angle - rotateState.lastAngle;
    if (delta > Math.PI) delta -= 2 * Math.PI;
    if (delta < -Math.PI) delta += 2 * Math.PI;
    rotateState.rotation += delta * 180 / Math.PI;
    rotateState.lastAngle = angle;
    const radians = rotateState.rotation * Math.PI / 180;
    selected.rotation = rotateState.rotation;
    selected.x = rotateState.center.x - Math.cos(radians) * selected.width / 2 +
      Math.sin(radians) * selected.height / 2;
    selected.y = rotateState.center.y - Math.sin(radians) * selected.width / 2 -
      Math.cos(radians) * selected.height / 2;
    if (event.shiftKey) {
      const snappedRotation = Math.round(selected.rotation / 15) * 15;
      const snappedRadians = snappedRotation * Math.PI / 180;
      selected.rotation = snappedRotation;
      selected.x = rotateState.center.x - Math.cos(snappedRadians) * selected.width / 2 +
        Math.sin(snappedRadians) * selected.height / 2;
      selected.y = rotateState.center.y - Math.sin(snappedRadians) * selected.width / 2 -
        Math.cos(snappedRadians) * selected.height / 2;
    }
  }

  function updateViewBox() {
    const width = state.width * 100 / zoom;
    const height = state.height * 100 / zoom;
    const x = (state.width * 100 - width) / 2 + panX;
    const y = (state.height * 100 - height) / 2 + panY;
    elements.planSvg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
    elements.canvasBackground.setAttribute("x", x);
    elements.canvasBackground.setAttribute("y", y);
    elements.canvasBackground.setAttribute("width", width);
    elements.canvasBackground.setAttribute("height", height);
    elements.zoomValue.textContent = `${Math.round(zoom * 100)}%`;
  }

  function setZoom(value) {
    zoom = Math.min(2, Math.max(0.65, value));
    render();
  }

  function setZoomAtPoint(value, event) {
    const point = getSvgPoint(event);
    const oldWidth = state.width * 100 / zoom;
    const oldHeight = state.height * 100 / zoom;
    const oldX = (state.width * 100 - oldWidth) / 2 + panX;
    const oldY = (state.height * 100 - oldHeight) / 2 + panY;
    const anchorX = (point.x - oldX) / oldWidth;
    const anchorY = (point.y - oldY) / oldHeight;

    zoom = Math.min(2, Math.max(0.65, value));
    const newWidth = state.width * 100 / zoom;
    const newHeight = state.height * 100 / zoom;
    panX = point.x - anchorX * newWidth - (state.width * 100 - newWidth) / 2;
    panY = point.y - anchorY * newHeight - (state.height * 100 - newHeight) / 2;
    render();
  }

  function updateCanvasCursor() {
    elements.planSvg.style.cursor = panState || resizeState || rotateState
      ? "grabbing"
      : spacePressed
        ? "grab"
        : activeTool === "select" ? "default" : "crosshair";
  }

  function updateDrawingCursor(event) {
    if (activeTool === "select") return;
    const svgPoint = getSvgPoint(event);
    const rawPoint = { x: svgPoint.x / 100, y: svgPoint.y / 100 };
    if (activeTool === "measure") {
      cursorPoint = snapMeasurementPoint(rawPoint, event);
      return;
    }
    const points = activeTool === "boundary" ? boundaryDraft : objectDraft;
    cursorPoint = snapPoint(rawPoint, points[points.length - 1] || null, event);
  }

  elements.canvasFrame.addEventListener("wheel", (event) => {
    event.preventDefault();
    const delta = event.deltaY || event.deltaX;
    if (delta !== 0) setZoomAtPoint(zoom * Math.exp(-delta * 0.0005), event);
  }, { passive: false });
  window.addEventListener("resize", render);

  document.querySelectorAll(".tool-button").forEach((button) => {
    button.addEventListener("click", () => setTool(button.dataset.tool));
  });
  elements.addBedButton.addEventListener("click", () => addObject("bed"));
  elements.addStructureButton.addEventListener("click", () => {
    if (state.boundary.length < 3) return;
    addObject("structure");
  });
  elements.measurementToggle.addEventListener("click", () => {
    snapshot();
    state.showMeasurements = !state.showMeasurements;
    render();
    scheduleSave();
  });
  elements.snapToggle.addEventListener("click", () => {
    snapshot();
    state.snapEnabled = !state.snapEnabled;
    render();
    scheduleSave();
  });
  document.querySelector("#clearButton").addEventListener("click", clearPlan);
  document.querySelector("#startBoundaryButton").addEventListener("click", () => setTool("boundary"));
  elements.finishShapeButton.addEventListener("click", finishDrawing);
  elements.cancelDrawingButton.addEventListener("click", () => {
    boundaryDraft = [];
    objectDraft = [];
    measureDraft = [];
    if (activeTool === "measure") tapeMeasurement = null;
    drawingError = "";
    cursorPoint = null;
    setTool("select");
  });

  elements.planSvg.addEventListener("pointerdown", (event) => {
    if (event.button === 1 || (event.button === 0 && spacePressed)) {
      panState = {
        startX: event.clientX,
        startY: event.clientY,
        originalPanX: panX,
        originalPanY: panY,
        suppressClick: event.button === 0,
      };
      elements.planSvg.setPointerCapture(event.pointerId);
      updateCanvasCursor();
      event.preventDefault();
      return;
    }
    if (activeTool !== "select") return;
    const dimensionLabel = event.target.closest("[data-dimension-target]");
    if (dimensionLabel) {
      return;
    }
    const rotationHandle = event.target.closest("[data-rotate-handle]");
    if (rotationHandle) {
      const handleGroup = rotationHandle.closest("[data-id]");
      const item = state.objects.find((candidate) => candidate.id === handleGroup?.getAttribute("data-id"));
      if (!item) return;
      const point = getSvgPoint(event);
      const center = getItemWorldPoint(item, { x: item.width / 2, y: item.height / 2 });
      rotateState = {
        id: item.id,
        center,
        lastAngle: Math.atan2(point.y / 100 - center.y, point.x / 100 - center.x),
        rotation: item.rotation || 0,
        originalState: JSON.stringify(state),
      };
      elements.planSvg.setPointerCapture(event.pointerId);
      updateCanvasCursor();
      event.preventDefault();
      return;
    }
    const resizeHandle = event.target.closest("[data-resize-handle]");
    if (resizeHandle) {
      const handleGroup = resizeHandle.closest("[data-id]");
      const item = state.objects.find((candidate) => candidate.id === handleGroup?.getAttribute("data-id"));
      if (!item) return;
      const handle = Number(resizeHandle.getAttribute("data-resize-handle"));
      const anchorLocal = getItemLocalCorners(item.width, item.height)[(handle + 2) % 4];
      resizeState = {
        id: item.id,
        handle,
        anchor: getItemWorldPoint(item, anchorLocal),
        original: { ...item, points: item.points?.map((point) => ({ ...point })) },
        originalState: JSON.stringify(state),
      };
      elements.planSvg.setPointerCapture(event.pointerId);
      updateCanvasCursor();
      event.preventDefault();
      return;
    }
    const edge = event.target.closest("[data-edge-index]");
    if (edge) {
      state.selectedId = null;
      selectedBoundaryIndex = Number(edge.getAttribute("data-edge-index"));
      selectedObjectEdgeIndex = null;
      edgeEditError = "";
      objectEdgeEditError = "";
      render();
      event.preventDefault();
      return;
    }
    const group = event.target.closest("[data-id]");
    if (group) {
      const id = group.getAttribute("data-id");
      selectedBoundaryIndex = null;
      selectedObjectEdgeIndex = null;
      edgeEditError = "";
      objectEdgeEditError = "";
      if (state.selectedId !== id) {
        state.selectedId = id;
        render();
      }
      const point = getSvgPoint(event);
      const selected = state.objects.find((item) => item.id === id);
      dragState = {
        id,
        startX: point.x / 100,
        startY: point.y / 100,
        originalX: selected.x,
        originalY: selected.y,
        originalState: JSON.stringify(state),
      };
      elements.planSvg.setPointerCapture(event.pointerId);
      event.preventDefault();
    } else if (state.selectedId) {
      state.selectedId = null;
      selectedBoundaryIndex = null;
      selectedObjectEdgeIndex = null;
      edgeEditError = "";
      objectEdgeEditError = "";
      render();
    } else if (selectedBoundaryIndex !== null) {
      selectedBoundaryIndex = null;
      selectedObjectEdgeIndex = null;
      edgeEditError = "";
      render();
    }
  });

  elements.planSvg.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const dimensionLabel = event.target.closest("[data-dimension-target]");
    if (!dimensionLabel) return;
    event.preventDefault();
    event.stopPropagation();
    openInlineDimensionEditor(dimensionLabel);
  });

  elements.planSvg.addEventListener("pointermove", (event) => {
    if (panState) {
      const matrix = elements.planSvg.getScreenCTM();
      if (!matrix) return;
      const deltaX = event.clientX - panState.startX;
      const deltaY = event.clientY - panState.startY;
      panX = panState.originalPanX - deltaX / matrix.a;
      panY = panState.originalPanY - deltaY / matrix.d;
      updateViewBox();
      updateDrawingCursor(event);
      render();
      return;
    }
    if (resizeState) {
      const point = getSvgPoint(event);
      updateResize({ x: point.x / 100, y: point.y / 100 });
      render();
      return;
    }
    if (rotateState) {
      const point = getSvgPoint(event);
      updateRotation({ x: point.x / 100, y: point.y / 100 }, event);
      render();
      return;
    }
    if (!dragState) {
      if (activeTool !== "select") {
        updateDrawingCursor(event);
        render();
      }
      return;
    }
    const point = getSvgPoint(event);
    const selected = state.objects.find((item) => item.id === dragState.id);
    if (!selected) return;
    const dx = (point.x / 100 - dragState.startX);
    const dy = (point.y / 100 - dragState.startY);
    const position = snapObjectPosition({
      x: dragState.originalX + dx,
      y: dragState.originalY + dy,
    }, selected, event);
    selected.x = position.x;
    selected.y = position.y;
    render();
    elements.coordinates.textContent = `X ${formatDistance(selected.x)}  ·  Y ${formatDistance(selected.y)}`;
  });

  elements.planSvg.addEventListener("pointerup", () => {
    if (panState) {
      const suppressClick = panState.suppressClick;
      panState = null;
      if (suppressClick) {
        suppressNextClick = true;
        window.setTimeout(() => { suppressNextClick = false; }, 100);
      }
      updateCanvasCursor();
      return;
    }
    if (resizeState || rotateState) {
      const originalState = resizeState?.originalState || rotateState.originalState;
      const changed = JSON.stringify(state) !== originalState;
      if (changed) pushSnapshot(originalState);
      resizeState = null;
      rotateState = null;
      updateCanvasCursor();
      render();
      if (changed) scheduleSave();
      return;
    }
    if (!dragState) return;
    const selected = state.objects.find((item) => item.id === dragState.id);
    const moved = selected && (selected.x !== dragState.originalX || selected.y !== dragState.originalY);
    if (moved) pushSnapshot(dragState.originalState);
    dragState = null;
    render();
    if (moved) scheduleSave();
  });
  elements.planSvg.addEventListener("pointercancel", () => {
    if (resizeState || rotateState) {
      const originalState = resizeState?.originalState || rotateState.originalState;
      state = JSON.parse(originalState);
    }
    panState = null;
    dragState = null;
    resizeState = null;
    rotateState = null;
    updateCanvasCursor();
    render();
  });

  elements.planSvg.addEventListener("click", (event) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }
    const dimensionLabel = event.target.closest("[data-dimension-target]");
    if (activeTool === "select" && dimensionLabel) {
      openInlineDimensionEditor(dimensionLabel);
      event.preventDefault();
      return;
    }
    if (activeTool !== "select") handleDrawingClick(event);
  });

  elements.applyDimensionEdit.addEventListener("click", commitInlineDimensionEdit);
  elements.cancelDimensionEdit.addEventListener("click", closeInlineDimensionEditor);
  [elements.inlineEdgeLength, elements.inlineEdgeAngle].forEach((input) => {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commitInlineDimensionEdit();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeInlineDimensionEditor();
      }
    });
  });

  elements.itemName.addEventListener("change", () => {
    const selected = state.objects.find((item) => item.id === state.selectedId);
    if (!selected) return;
    const name = elements.itemName.value.trim();
    if (!name || name === selected.name) {
      elements.itemName.value = selected.name;
      return;
    }
    snapshot();
    selected.name = name;
    render();
    scheduleSave();
  });
  elements.itemTexture.addEventListener("change", () => updateSelectedTexture(elements.itemTexture.value));
  elements.itemWidth.addEventListener("change", () => updateSelected("width", elements.itemWidth.value, true));
  elements.itemHeight.addEventListener("change", () => updateSelected("height", elements.itemHeight.value, true));
  elements.itemX.addEventListener("change", () => updateSelected("x", elements.itemX.value, true));
  elements.itemY.addEventListener("change", () => updateSelected("y", elements.itemY.value, true));
  elements.itemRotation.addEventListener("change", () => updateSelected("rotation", elements.itemRotation.value));
  elements.objectEdgeLength.addEventListener("change", updateSelectedObjectEdge);
  elements.objectEdgeAngle.addEventListener("change", updateSelectedObjectEdge);
  elements.edgeLength.addEventListener("change", updateBoundaryEdge);
  elements.edgeAngle.addEventListener("change", updateBoundaryEdge);
  elements.edgeDetails.addEventListener("submit", (event) => event.preventDefault());

  elements.unitSelect.addEventListener("change", () => {
    snapshot();
    state.units = elements.unitSelect.value;
    render();
    scheduleSave();
  });
  elements.planName.addEventListener("change", () => {
    const name = elements.planName.value.trim();
    if (!name) {
      elements.planName.value = state.name;
      return;
    }
    snapshot();
    state.name = name;
    scheduleSave();
  });

  document.querySelector("#deleteButton").addEventListener("click", () => {
    if (!state.selectedId) return;
    snapshot();
    state.objects = state.objects.filter((item) => item.id !== state.selectedId);
    state.selectedId = null;
    selectedObjectEdgeIndex = null;
    render();
    scheduleSave();
  });

  document.querySelector("#duplicateButton").addEventListener("click", () => {
    const selected = state.objects.find((item) => item.id === state.selectedId);
    if (!selected) return;
    snapshot();
    const duplicate = {
      ...selected,
      id: `${selected.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${selected.name} copy`,
      x: selected.x + 0.35,
      y: selected.y + 0.35,
    };
    state.objects.push(duplicate);
    state.selectedId = duplicate.id;
    selectedObjectEdgeIndex = null;
    render();
    scheduleSave();
  });

  document.querySelector("#undoButton").addEventListener("click", () => {
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify(state));
    restoreSnapshot(undoStack.pop());
    updateHistoryButtons();
  });
  document.querySelector("#redoButton").addEventListener("click", () => {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify(state));
    restoreSnapshot(redoStack.pop());
    updateHistoryButtons();
  });

  document.querySelector("#zoomOutButton").addEventListener("click", () => setZoom(zoom - 0.1));
  document.querySelector("#zoomInButton").addEventListener("click", () => setZoom(zoom + 0.1));
  document.querySelector("#fitButton").addEventListener("click", () => {
    panX = 0;
    panY = 0;
    setZoom(1);
  });
  document.querySelector("#printButton").addEventListener("click", () => window.print());
  document.querySelector("#exportButton").addEventListener("click", () => {
    const copy = elements.planSvg.cloneNode(true);
    copy.querySelector("#draftLayer").replaceChildren();
    copy.setAttribute("xmlns", SVG_NS);
    copy.setAttribute("width", `${state.width * 100}`);
    copy.setAttribute("height", `${state.height * 100}`);
    copy.setAttribute("viewBox", `0 0 ${state.width * 100} ${state.height * 100}`);
    const background = copy.querySelector("#canvasBackground");
    background.setAttribute("x", "0");
    background.setAttribute("y", "0");
    background.setAttribute("width", `${state.width * 100}`);
    background.setAttribute("height", `${state.height * 100}`);
    copy.querySelectorAll(".measurement-label").forEach((label) => {
      const text = label.querySelector("text");
      const rect = label.querySelector("rect");
      const labelWidth = Math.max(70, text.textContent.length * 6.4 + 14);
      rect.setAttribute("x", `${-labelWidth / 2}`);
      rect.setAttribute("y", "-11");
      rect.setAttribute("width", `${labelWidth}`);
      rect.setAttribute("height", "22");
      rect.setAttribute("rx", "5");
      text.style.removeProperty("font-size");
    });
    copy.querySelectorAll(".object-label").forEach((label) => {
      label.style.removeProperty("font-size");
    });
    const exportStyles = document.createElementNS(SVG_NS, "style");
    exportStyles.textContent = `
      .canvas-background { fill: url(#majorGrid); }
      .garden-fill { fill: #f4f6ed; stroke: #77916f; stroke-width: 3; }
      .measurement-label rect { fill: #fff; stroke: #dbe5d8; stroke-width: 1; }
      .measurement-label text { fill: #3f5940; font: 600 12px sans-serif; text-anchor: middle; dominant-baseline: middle; }
      .measurement-label.is-live rect { fill: #f5faf2; stroke: #96b18f; }
      .object-group.bed .object-shape { fill: #e8ebd8; stroke: #9ca47d; stroke-width: 2; }
      .object-group.structure .object-shape { fill: #e2ece9; stroke: #8ca49c; stroke-width: 2; }
      .object-group .object-label { fill: #5d6758; font: 600 12px sans-serif; text-anchor: middle; dominant-baseline: middle; }
      .object-group.structure .object-label { fill: #59736b; }
    `;
    copy.querySelector("defs").append(exportStyles);
    const blob = new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${state.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "plotwise-plan"}.svg`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  document.querySelector("#newPlanButton").addEventListener("click", () => {
    if ((state.objects.length || state.boundary.length) &&
      !window.confirm("Start a fresh plan? Your current plan will be replaced.")) return;
    snapshot();
    state = defaultPlan();
    selectedBoundaryIndex = null;
    selectedObjectEdgeIndex = null;
    edgeEditError = "";
    drawingError = "";
    measureDraft = [];
    tapeMeasurement = null;
    panX = 0;
    panY = 0;
    zoom = 1;
    setTool("select");
    scheduleSave();
  });

  document.addEventListener("keydown", (event) => {
    if (event.code === "Space" && !event.target.matches("input, select, textarea, button")) {
      event.preventDefault();
      spacePressed = true;
      updateCanvasCursor();
      return;
    }
    if (event.target.matches("input, select, textarea")) return;
    if (event.key.toLowerCase() === "v") setTool("select");
    if (event.key === "Escape" && (activeTool !== "select" || tapeMeasurement)) {
      boundaryDraft = [];
      objectDraft = [];
      measureDraft = [];
      tapeMeasurement = null;
      drawingError = "";
      cursorPoint = null;
      setTool("select");
    }
    if ((event.key === "Delete" || event.key === "Backspace") && state.selectedId) {
      document.querySelector("#deleteButton").click();
    }
  });
  document.addEventListener("keyup", (event) => {
    if (event.code !== "Space") return;
    spacePressed = false;
    updateCanvasCursor();
  });
  window.addEventListener("blur", () => {
    spacePressed = false;
    updateCanvasCursor();
  });

  if (state.boundary.length >= 3) normalizePlotCoordinates();
  render();
  updateHistoryButtons();
})();
