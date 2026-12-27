// Mini window placement math (port of electron/snap.mjs). Logical pixels.
#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Mini capsule sizes (window bounds; the capsule fills it minus an 8 px margin)
pub fn mini_size(name: &str) -> Option<(f64, f64)> {
    match name {
        "small" => Some((340.0, 76.0)),
        "medium" => Some((420.0, 96.0)),
        "large" => Some((520.0, 120.0)),
        _ => None,
    }
}

fn overlap(a: &Rect, b: &Rect) -> f64 {
    let w = ((a.x + a.width).min(b.x + b.width) - a.x.max(b.x)).max(0.0);
    let h = ((a.y + a.height).min(b.y + b.height) - a.y.max(b.y)).max(0.0);
    w * h
}

/// The work area the window mostly sits on, else the nearest one by centre.
pub fn area_for(b: &Rect, areas: &[Rect]) -> Option<Rect> {
    let first = *areas.first()?;
    let (mut best, mut score) = (first, -1.0);
    for a in areas {
        let s = overlap(b, a);
        if s > score {
            best = *a;
            score = s;
        }
    }
    if score > 0.0 {
        return Some(best);
    }
    let (cx, cy) = (b.x + b.width / 2.0, b.y + b.height / 2.0);
    let dist = |a: &Rect| (cx - (a.x + a.width / 2.0)).hypot(cy - (a.y + a.height / 2.0));
    areas.iter().copied().reduce(|m, a| if dist(&a) < dist(&m) { a } else { m })
}

/// Snapped into the nearest corner when dropped within `threshold` px of both edges; None otherwise.
pub fn snap_to_corner(b: &Rect, areas: &[Rect]) -> Option<Rect> {
    let (threshold, margin) = (48.0, 12.0);
    let wa = area_for(b, areas)?;
    let left = (b.x - wa.x).abs();
    let right = (wa.x + wa.width - (b.x + b.width)).abs();
    let top = (b.y - wa.y).abs();
    let bottom = (wa.y + wa.height - (b.y + b.height)).abs();
    if left.min(right) > threshold || top.min(bottom) > threshold {
        return None;
    }
    let x = if left <= right { wa.x + margin } else { wa.x + wa.width - b.width - margin };
    let y = if top <= bottom { wa.y + margin } else { wa.y + wa.height - b.height - margin };
    Some(Rect { x: x.round(), y: y.round(), width: b.width, height: b.height })
}

/// New size, keeping whichever edges the window hugs, kept on screen.
pub fn resize_anchored(b: &Rect, size: (f64, f64), areas: &[Rect]) -> Rect {
    let threshold = 48.0;
    let (mut x, mut y) = (b.x, b.y);
    if let Some(wa) = area_for(b, areas) {
        if (wa.x + wa.width - (b.x + b.width)).abs() <= threshold {
            x = b.x + b.width - size.0;
        }
        if (wa.y + wa.height - (b.y + b.height)).abs() <= threshold {
            y = b.y + b.height - size.1;
        }
        x = x.max(wa.x).min(wa.x + wa.width - size.0);
        y = y.max(wa.y).min(wa.y + wa.height - size.1);
    }
    Rect { x: x.round(), y: y.round(), width: size.0, height: size.1 }
}

#[cfg(test)]
mod tests {
    use super::*;
    const WA: Rect = Rect { x: 0.0, y: 0.0, width: 1920.0, height: 1040.0 };
    #[test]
    fn snaps_bottom_right() {
        let b = Rect { x: 1480.0, y: 920.0, width: 420.0, height: 96.0 };
        assert_eq!(snap_to_corner(&b, &[WA]), Some(Rect { x: 1488.0, y: 932.0, width: 420.0, height: 96.0 }));
        assert_eq!(snap_to_corner(&Rect { x: 700.0, ..b }, &[WA]), None);
    }
    #[test]
    fn grows_up_and_left() {
        let b = Rect { x: 1488.0, y: 932.0, width: 420.0, height: 96.0 };
        assert_eq!(resize_anchored(&b, (520.0, 120.0), &[WA]), Rect { x: 1388.0, y: 908.0, width: 520.0, height: 120.0 });
    }
}
