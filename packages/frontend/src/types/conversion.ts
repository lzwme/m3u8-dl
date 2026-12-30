/** 转换任务。与后端 `src/lib/converter.ts` 的 ConversionTask 保持一致。 */
export interface ConversionTask {
  id: string;
  inputPath: string;
  outputPath: string;
  format: string;
  quality: string;
  status: 'pending' | 'converting' | 'done' | 'failed';
  progress: number;
  error?: string;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
}

export interface ConversionOptions {
  videoFormats: string[];
  audioFormats: string[];
  qualities: string[];
}
