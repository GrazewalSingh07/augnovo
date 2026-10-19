// /files/<key> on the chat domain -> <key> in the uploads bucket
function handler(event) {
  var req = event.request;
  if (req.uri.indexOf('/files/') === 0) req.uri = req.uri.substring(6);
  return req;
}
