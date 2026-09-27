const axios = require('axios');
const { AI_SERVICE_URL, AI_SERVICE_TOKEN } = require('../config');

const authHeader = AI_SERVICE_TOKEN
  ? { Authorization: `Bearer ${AI_SERVICE_TOKEN}` }
  : {};

const aiPost = (path, body, opts = {}) => {
  const { headers = {}, ...rest } = opts;
  return axios.post(`${AI_SERVICE_URL}${path}`, body, {
    ...rest,
    headers: { ...authHeader, ...headers },
  });
};

const aiGet = (path, opts = {}) => {
  const { headers = {}, ...rest } = opts;
  return axios.get(`${AI_SERVICE_URL}${path}`, {
    ...rest,
    headers: { ...authHeader, ...headers },
  });
};

const aiDelete = (path, opts = {}) => {
  const { headers = {}, ...rest } = opts;
  return axios.delete(`${AI_SERVICE_URL}${path}`, {
    ...rest,
    headers: { ...authHeader, ...headers },
  });
};

module.exports = { aiPost, aiGet, aiDelete };
