import os
import json
import glob

models_dir = os.path.join(os.path.dirname(__file__), 'models')

# Find all JSON manifest files
manifest_files = glob.glob(os.path.join(models_dir, '*.json'))

for manifest_path in manifest_files:
    with open(manifest_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    
    modified = False
    
    # Iterate through weights in manifest to find paths
    if isinstance(data, list): # Some manifests are lists, some are dicts
        for entry in data:
            if 'paths' in entry:
                new_paths = []
                for path in entry['paths']:
                    # If it doesn't end with .bin, we add it
                    if not path.endswith('.bin'):
                        old_shard_path = os.path.join(models_dir, path)
                        new_shard_name = path + '.bin'
                        new_shard_path = os.path.join(models_dir, new_shard_name)
                        
                        # Rename the actual file if it exists
                        if os.path.exists(old_shard_path):
                            os.rename(old_shard_path, new_shard_path)
                            print(f"Renamed {path} to {new_shard_name}")
                        
                        new_paths.append(new_shard_name)
                        modified = True
                    else:
                        new_paths.append(path)
                entry['paths'] = new_paths
    
    # Save the updated manifest
    if modified:
        with open(manifest_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2)
        print(f"Updated manifest: {os.path.basename(manifest_path)}")

print("All models and manifests have been updated with .bin extensions to prevent MIME type 404 errors.")
