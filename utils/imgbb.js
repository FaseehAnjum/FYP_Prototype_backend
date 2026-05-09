// Upload a file buffer to ImgBB and return the hosted URL.
// ImgBB accepts a base64-encoded image in a multipart/form field named "image".
// We use the simpler form: x-www-form-urlencoded with image=<base64>.

const axios = require('axios');

async function uploadToImgBB(buffer) {
  const apiKey = process.env.IMGBB_API_KEY;
  if (!apiKey) throw new Error('IMGBB_API_KEY not configured');

  const base64 = buffer.toString('base64');
  const params = new URLSearchParams();
  params.append('image', base64);

  const url = `https://api.imgbb.com/1/upload?key=${apiKey}`;
  const { data } = await axios.post(url, params, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 30000,
  });

  if (!data || !data.success) throw new Error('ImgBB upload failed');
  return data.data.url; // direct image URL
}

module.exports = { uploadToImgBB };
