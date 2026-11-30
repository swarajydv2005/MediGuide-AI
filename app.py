"""
MediGuide — Flask Backend
Disease Prediction + Full Info (Medications, Diet, Workout, Precautions) + Doctor Finder
"""

import os, sys, pickle
import numpy as np
from flask import Flask, render_template, request, jsonify

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from model.doctors import DISEASE_SPECIALIST, SEVERITY_LEVEL, DISEASE_ICON, get_doctor_links

app = Flask(__name__)
MODEL_PATH = os.path.join(os.path.dirname(__file__), 'model', 'mediguide_artifacts.pkl')

# ── Load artifacts ────────────────────────────────────────────────────────────
def load_artifacts():
    if not os.path.exists(MODEL_PATH):
        print("⚡ Model not found — training now…")
        from model.train import train_model
        train_model()
    with open(MODEL_PATH, 'rb') as f:
        return pickle.load(f)

arts = load_artifacts()
model         = arts['model']
le            = arts['label_encoder']
FEATURE_COLS  = arts['feature_cols']
desc_map      = arts['desc_map']
meds_map      = arts['meds_map']
diet_map      = arts['diet_map']
prec_map      = arts['prec_map']
work_map      = arts['work_map']
sev_map       = arts['sev_map']

# ── Symptom display labels ────────────────────────────────────────────────────
SYMPTOM_LABELS = {s: s.replace('_', ' ').strip().title() for s in FEATURE_COLS}

# ── Routes ────────────────────────────────────────────────────────────────────
@app.route('/')
def index():
    symptoms = [{'id': s, 'label': SYMPTOM_LABELS[s]} for s in FEATURE_COLS]
    return render_template('index.html', symptoms=symptoms, total=len(FEATURE_COLS))


@app.route('/predict', methods=['POST'])
def predict():
    try:
        data             = request.get_json(force=True)
        selected_syms    = data.get('symptoms', [])

        if len(selected_syms) < 2:
            return jsonify({'error': 'Please select at least 2 symptoms for an accurate prediction.'}), 400

        # Build feature vector
        vec = np.zeros(len(FEATURE_COLS))
        for s in selected_syms:
            s_clean = s.strip()
            if s_clean in FEATURE_COLS:
                vec[FEATURE_COLS.index(s_clean)] = 1

        # Predict
        proba      = model.predict_proba([vec])[0]
        top_idx    = np.argsort(proba)[::-1][:5]
        diseases   = le.inverse_transform(top_idx)
        top_preds  = [(d, float(proba[i]) * 100) for d, i in zip(diseases, top_idx) if proba[i] > 0.005]

        primary = top_preds[0][0] if top_preds else 'Unknown'
        conf    = top_preds[0][1] if top_preds else 0.0

        # Severity
        sev_label, sev_color = SEVERITY_LEVEL.get(primary, ('Unknown', 'yellow'))

        # Symptom severity score
        sym_score = sum(sev_map.get(s.strip(), 0) for s in selected_syms)

        # Doctor info
        specialist  = DISEASE_SPECIALIST.get(primary, 'General Physician')
        doc_links   = get_doctor_links(specialist)
        icon        = DISEASE_ICON.get(primary, '🏥')

        return jsonify({
            'success'        : True,
            'primary'        : primary,
            'confidence'     : round(conf, 1),
            'severity_label' : sev_label,
            'severity_color' : sev_color,
            'symptom_score'  : sym_score,
            'icon'           : icon,
            'description'    : desc_map.get(primary, 'Consult a doctor for detailed information.'),
            'medications'    : meds_map.get(primary, []),
            'diet'           : diet_map.get(primary, []),
            'precautions'    : prec_map.get(primary, []),
            'workout'        : work_map.get(primary, []),
            'specialist'     : specialist,
            'doctor_links'   : doc_links,
            'other_predictions': [
                {'disease': d, 'confidence': round(c, 1)}
                for d, c in top_preds[1:4] if c > 1
            ],
        })

    except Exception as e:
        import traceback; traceback.print_exc()
        return jsonify({'error': str(e)}), 500


@app.route('/symptoms')
def get_symptoms():
    return jsonify([{'id': s, 'label': SYMPTOM_LABELS[s]} for s in FEATURE_COLS])


if __name__ == '__main__':
    print("\n" + "═"*55)
    print("  🏥  MediGuide AI — Disease Prediction System")
    print("═"*55)
    print("  Open your browser: http://localhost:5000")
    print("  Stop server:       CTRL+C\n")
    app.run(debug=True, host='0.0.0.0', port=5000)
