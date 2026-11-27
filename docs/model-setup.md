# Configure the modeling agent

English · [简体中文](model-setup.zh-CN.md) · [Back to ClayCue](../README.md)

Copy `.env.example` to `.env` next to `studio.py`. Edit the copy, not the example. Replace the address and model ID below with the provider’s values and put your own API key on the third line.

```dotenv
CLAYCUE_MODEL_URL=https://your-provider.example/v1
CLAYCUE_MODEL_ID=your-model-id
CLAYCUE_API_KEY=
CLAYCUE_BLENDER=
```

Set the fourth line only if ClayCue cannot find Blender; use the executable, not the containing folder. Stop and restart `python3 studio.py` and refresh the desk. The message **模型已配置** means the three model settings are present. It does not confirm that the provider accepts the key.

The provider must accept `POST /chat/completions`, Bearer authentication and `messages`, and return text in `choices[0].message.content`. Supply the complete endpoint or an API base. For a base, ClayCue appends `/chat/completions` but does not guess whether `/v1` is required. Remote endpoints must use HTTPS. Shell environment variables override values in `.env`.

## When data leaves the desk

Select the configured model (使用已配置的模型) and describe a set piece, for example: “Put a low rack against the right wall and leave room between the actors.” Clicking **向模型请求提案** sends the brief, project title and a compact summary of actor marks, set names and positions, and cameras to your chosen provider. The local service authenticates the request. It does not send the full project file or scene meshes to the model and does not expose the key in the browser.

PNG and JPEG references are optional, up to 1.5 MiB each; this version attaches one image per request. An image is sent only with explicit consent for that submission. The model can propose an approximate layout from what it sees; it does not recover precise measurements from one photo. If the provider only handles text, leave the image out.

The provider may bill a model submission. Building the preview in Blender, accepting it and exporting video do not make another model call. ClayCue does not resubmit on timeout. Check the provider’s records if a response is lost. Do not include your key in project files, screenshots or commits. Git ignores `.env` and the desk does not serve it over HTTP.

## If something goes wrong

- **Blender not found:** check that `CLAYCUE_BLENDER` points to an executable, then restart.
- **HTTP 401 or 403:** verify the key and model access with your provider. An endpoint that only supports the Responses API is not compatible with this adapter.
- **Invalid proposal:** the response failed format or geometry checks. The scene is unchanged. You can narrow the brief and decide whether to submit again.
- **Save-file warning:** the browser may be out of draft storage. Click **保存** to download the project. Clearing browser data removes its draft, not a downloaded file.

The fixed sample needs no API key. This release ships no model weights, shared key or generation credits.
