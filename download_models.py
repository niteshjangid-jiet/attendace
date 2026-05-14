import os
import urllib.request
import ssl

# Bypass SSL verification if needed (common issue on some Windows environments)
ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

models_dir = os.path.join(os.path.dirname(__file__), 'models')
os.makedirs(models_dir, exist_ok=True)

base_url = "https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/"

files_to_download = [
    "tiny_face_detector_model-weights_manifest.json",
    "tiny_face_detector_model-shard1",
    "face_landmark_68_model-weights_manifest.json",
    "face_landmark_68_model-shard1",
    "face_recognition_model-weights_manifest.json",
    "face_recognition_model-shard1",
    "face_recognition_model-shard2"
]

print("Downloading AI models to local folder...")
for file_name in files_to_download:
    url = base_url + file_name
    dest = os.path.join(models_dir, file_name)
    if not os.path.exists(dest):
        print(f"Downloading {file_name}...")
        try:
            with urllib.request.urlopen(url, context=ctx) as response, open(dest, 'wb') as out_file:
                data = response.read()
                out_file.write(data)
            print(f"Success: {file_name}")
        except Exception as e:
            print(f"Failed to download {file_name}: {e}")
    else:
        print(f"Already exists: {file_name}")

print("Model download process completed!")
