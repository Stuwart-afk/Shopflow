import {json,type RequestHandler} from 'express';

// Only draft writes carry embedded JPEGs. Keep the default parser for other routes.
const parseDraft=json({limit:'16mb'});
export const inspectionBody:RequestHandler=(req,res,next)=>{
  if (req.path==='/' && (req.method==='POST'||req.method==='PATCH')) return parseDraft(req,res,next);
  next();
};
