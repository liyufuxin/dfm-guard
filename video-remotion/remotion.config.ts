import { Config } from '@remotion/cli/config';

// 逐帧截图走 jpeg 更快；最终编码仍是 h264 mp4
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setCodec('h264');
Config.setCrf(18);
Config.setPixelFormat('yuv420p');

// 本机没有独立显卡时 angle 最稳；Apple Silicon 上改 metal
Config.setChromiumOpenGlRenderer('angle');
Config.setConcurrency(4);
