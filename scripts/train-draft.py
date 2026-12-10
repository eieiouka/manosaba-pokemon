"""Fit the draft coefficients offline. See train-draft.mjs for commands.

Tested with numpy 2.3.5, scipy 1.17.0, scikit-learn 1.8.0. Use --write
to explicitly replace the coefficient block after changing the game.
"""
import argparse
import json
import os
from pathlib import Path

os.environ["OPENBLAS_NUM_THREADS"] = "1"
import numpy as np
from scipy import sparse
from sklearn.linear_model import LogisticRegression


def features(a, b):
    pieces = []
    rows = len(a)

    def add(indices, width, scale):
        indices = indices.reshape(rows, -1)
        segments = np.arange(0, indices.size + 1, indices.shape[1])
        pieces.append(sparse.csr_matrix(
            (np.full(indices.size, float(scale)), indices.ravel(), segments),
            (rows, width),
        ))

    # Shrink sparse features with the input scales and fixed L2 penalty.
    add(a, 78, 1)
    add(a[:, 0], 78, .5)
    add(a[:, :, None] * 13 + b[:, None, :] // 6, 78 * 13, .5)
    add(a[:, 0, None] * 13 + b[:, 0, None] // 6, 78 * 13, .75)
    for left, right in [([0, 0, 1], [1, 2, 2]), ([1, 2, 2], [0, 0, 1])]:
        add(a[:, left] // 6 * 13 + a[:, right] // 6, 13 * 13, .5)
    return sparse.hstack(pieces).tocsr()


def matchup(values):
    # Opponent builds are unknown, so marginalize their counter-contribution.
    table = values.reshape(78, 13)
    opp = table.reshape(13, 6, 13).mean(1).T
    return table - opp.repeat(6, 0)


def fit(samples):
    a, b = samples[:, :3], samples[:, 3:6]
    x = features(a, b) - features(b, a)
    model = LogisticRegression(C=.035, fit_intercept=False, max_iter=100, tol=1e-7)
    v = model.fit(x, samples[:, -1]).coef_[0]
    base, lead, cross, versus, synergy = np.split(v, [78, 156, 1170, 2184])
    # First pair block is orientation-specific. Symmetrize it when drafting.
    sy = synergy[:169].reshape(13, 13) * .5
    return dict(base=base, lead=lead*.5, cross=matchup(cross*.5),
                versus=matchup(versus*.75), sy=sy+sy.T)


def coefficients(path):
    with path.open(encoding="utf-8-sig") as data:
        sets = json.loads(data.readline().removeprefix("#"))
        samples = np.loadtxt(data, dtype=int)
    if len(sets) != 13 or samples.shape[1] != 7:
        raise ValueError("Expected 13 species and a seven-column dataset")
    print(f"Fitting {len(samples):,} completed battles")
    lines = ["const sets=" + json.dumps(sets, separators=(",", ":")).replace(
        "{", "{\n ").replace('],"', '],\n "') + ";"]
    for key, val in fit(samples).items():
        digits = (val * 100).round().astype(int).tolist()
        values = json.dumps(digits, separators=(",", ":"))
        values = values.replace("[[", "[\n [").replace("],[", "],\n [").replace("]]", "]\n]")
        lines.append(f"const {key}={values};")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("samples", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    file = Path(__file__).resolve().parents[1] / "src" / "cpu-draft.js"
    original = file.read_text(encoding="utf-8")
    start = original.index("const sets=")
    end = original.index("const ids=")
    candidate = original[:start] + coefficients(args.samples) + original[end:]
    if candidate == original:
        print("Exact coefficient match")
    elif args.write:
        file.write_text(candidate, encoding="utf-8")
        print("Updated weights. Check the sample count comment and run node scripts/test-draft.mjs")
    else:
        raise SystemExit("Weights differ. Pass --write to update the local model.")
